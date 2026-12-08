window.__ModuleLoader__.load({
  id: 'dsh-enter-newline',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect } = React;

    const NS = 'dsh-enter-newline';
    const STORAGE_KEY = 'dsh-enter-newline';

    const MUTED = 'var(--dsw-alias-text-secondary, #8b93a7)';
    const LINE = 'var(--dsw-alias-border-secondary, rgba(128,128,128,.22))';
    const BRAND = 'var(--dsw-alias-brand-primary, #4d6bfe)';

    const MODES = ['newline', 'send', 'off'];

    function readSettings() {
      let raw = null;
      try { raw = window.localStorage.getItem(STORAGE_KEY); } catch (error) { raw = null; }
      let value = {};
      if (raw) { try { value = JSON.parse(raw) || {}; } catch (error) { value = {}; } }
      /* 0.1.x / 1.1.x 只存了 { enabled }: 迁移到 mode。 */
      let mode = value.mode;
      if (MODES.indexOf(mode) < 0) mode = value.enabled === false ? 'off' : 'newline';
      const overrides = {};
      if (value.overrides && typeof value.overrides === 'object') {
        Object.keys(value.overrides).forEach((key) => {
          if (MODES.indexOf(value.overrides[key]) >= 0) overrides[key] = value.overrides[key];
        });
      }
      return { mode, scoped: value.scoped === true, overrides };
    }

    /**
     * 当前工作区标识。DSH 是单页应用、URL 不带工作区，所以按可用信息逐级退化：
     * 1) 侧栏工作区行的 data-row-key（ws-<uuid>，better-workspace 提供）；
     * 2) 显式的 data-workspace-id；
     * 3) URL 第一段；
     * 4) 统一键 default。
     * 返回 { id, name }，name 只用于在面板上展示给用户看。
     */
    function currentWorkspace() {
      try {
        const row = document.querySelector('[data-row-key^="ws-"]');
        if (row) {
          const raw = String(row.getAttribute('data-row-key') || '');
          const id = raw.replace(/^ws-/, '') || 'default';
          const name = String(row.innerText || '').split('\n')[0].trim() || id.slice(0, 8);
          return { id, name };
        }
        const tagged = document.querySelector('[data-workspace-id]');
        if (tagged) {
          const id = tagged.getAttribute('data-workspace-id') || 'default';
          return { id, name: String(tagged.getAttribute('data-workspace-name') || id.slice(0, 8)) };
        }
        const seg = String(window.location.pathname || '').split('/').filter(Boolean);
        if (seg.length > 0) return { id: seg[0], name: seg[0] };
      } catch (error) { /* fall through */ }
      return { id: 'default', name: '默认' };
    }

    function workspaceKey() {
      return currentWorkspace().id;
    }

    function effectiveMode() {
      if (!settings.scoped) return settings.mode;
      const key = workspaceKey();
      return settings.overrides[key] || settings.mode;
    }

    let settings = readSettings();
    const listeners = new Set();

    function updateSettings(patch) {
      settings = Object.assign({}, settings, patch);
      try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch (error) {}
      listeners.forEach((fn) => { try { fn(settings); } catch (error) {} });
    }

    /** 把当前工作区的模式写进 overrides（scoped 打开时用）。 */
    function setWorkspaceMode(mode) {
      const key = workspaceKey();
      const overrides = Object.assign({}, settings.overrides, { [key]: mode });
      updateSettings({ overrides });
    }

    function isComposerEditor(target) {
      if (!(target instanceof Element)) return false;
      const editor = target.closest('[data-lexical-editor="true"]');
      if (editor === null) return false;
      if (editor.closest('[data-composer-seat]') !== null) return true;
      if (editor.closest('[data-conversation-region="composer"]') !== null) return true;
      return false;
    }

    /* A composer popup (@-mention / slash / popupSelect) owns Enter while open. */
    function overlayOpen() {
      const nodes = document.querySelectorAll(
        '[data-trigger-menu],[role="listbox"],[role="menu"]',
      );
      for (const node of nodes) {
        if (node.getClientRects().length > 0) return true;
      }
      return false;
    }

    /**
     * 判断这次按键是不是 Enter。
     *
     * 只认 `key === 'Enter'` / keyCode 13：中文输入法用空格选词时会送
     * `Process`/`Unidentified` + keyCode 229，若把它当 Enter 就会出现
     * 「点空格也换行」。移动端软键盘回车的 key 通常是 'Enter'，不受影响。
     */
    function isEnterKey(event) {
      if (event.keyCode === 229) return false;
      return event.key === 'Enter' || event.keyCode === 13;
    }

    /** 我们刚拦下的这次真实 Enter，keyup 阶段也要一并压住。 */
    let swallowKeyUp = false;

    /** 我们自己的合成事件，避免处理器把自己的重放当成用户按键。 */
    const replayed = new WeakSet();

    /**
     * 把一次 Enter 交给宿主自己的 keymap 处理。
     * shift 为真时宿主插入软换行，为假时走它原本的发送手势。
     */
    function replayEnter(composer, options) {
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        code: 'Enter',
        bubbles: true,
        cancelable: true,
        composed: true,
        shiftKey: Boolean(options && options.shiftKey),
        ctrlKey: Boolean(options && options.ctrlKey),
        metaKey: false,
        altKey: false,
        repeat: Boolean(options && options.repeat),
      });
      replayed.add(event);
      composer.dispatchEvent(event);
      return event;
    }

    /* 输入法组合结束后的宽限期：宿主自己也有 10ms 守卫，重复的 Enter 会被吞掉。 */
    const COMPOSITION_GRACE_MS = 12;
    /** 选词/确认用空格后，输入法可能补一个真正的 Enter；这段时间内不当作换行。 */
    const IME_ENTER_GUARD_MS = 300;
    let composingEndedAt = 0;
    let composing = false;

    /**
     * 最近一次看到的内容。
     *
     * 用来判断宿主是否已经在我们之前处理了这次 Enter：某些版本的宿主把 keymap
     * 挂在 window 捕获阶段且先于插件注册，原生的 Enter 会被它先插一个换行；
     * 此时再重放 Shift+Enter 就会变成两行。比对「按下瞬间的 DOM」与「上一次
     * input 之后的 DOM」即可知道宿主是否已经动过。
     */
    /**
     * 观察输入框的 DOM 变化，用来判断「宿主是否已经先一步处理了这次 Enter」。
     *
     * 某些版本的宿主把 keymap 挂在 window 捕获阶段、并且先于插件注册：原生
     * Enter 会被它先插一个换行，插件再重放 Shift+Enter 就变成两行。宿主插
     * 换行一定会新增 <p>/<br> 节点，而普通打字只是往段内加文本；keydown 时
     * `takeRecords()` 能同步拿到同一任务里已经发生的变更，据此跳过重放。
     */
    const observer = new MutationObserver(() => {});

    /** 这一批变更里是否新增了整行（<p>/<br>/<div>）。 */
    function hostInsertedLine(records) {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          const name = node.tagName;
          if (name === 'P' || name === 'BR' || name === 'DIV') return true;
        }
      }
      return false;
    }


    /**
     * 捕获阶段处理 Enter。
     * 「换行」= 在 composer 上重放一次 Shift+Enter，让宿主 keymap 自己插换行；
     * 「发送」= 重放一次普通 Enter（Shift+Enter 也照样发送）。
     * 不写 DOM、不补 beforeinput、不 execCommand —— 那样会和宿主的提交逻辑打架，
     * 表现为空格后自动换行、换行变成两行、或者整段草稿被回滚。
     */
    function onKeyDownCapture(event) {
      if (!(event.target instanceof Element)) return;
      const composer = event.target.closest('[data-composer-input]');
      if (composer === null) return;
      if (replayed.has(event)) return;
      if (event.isTrusted === false) return;
      if (!isEnterKey(event)) return;
      if (event.ctrlKey || event.altKey || event.metaKey) return;

      const mode = effectiveMode();
      if (mode === 'off') return;

      /* 组合中的 Enter 是选词，交给输入法。 */
      if (event.isComposing || composing) return;

      /* 补全/命令菜单打开时，Enter 属于菜单。 */
      if (overlayOpen()) return;

      const inGrace = Date.now() - composingEndedAt < COMPOSITION_GRACE_MS;

      if (mode === 'newline') {
        if (event.shiftKey) return;
        /* 组合刚结束后的一小段时间交还给输入法/宿主：空格选词后常紧跟一个 Enter。 */
        if (Date.now() - composingEndedAt < IME_ENTER_GUARD_MS) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        /* 宿主若已抢先把这次 Enter 处理成换行（新增了整行节点），不再重放，否则两行。 */
        if (hostInsertedLine(observer.takeRecords())) return;
        swallowKeyUp = true;
        replayEnter(composer, { shiftKey: true });
        /* 丢掉这次重放自己产生的变更，避免下次按键误判。 */
        queueMicrotask(() => { try { observer.takeRecords(); } catch (error) {} });
        return;
      }

      /* 发送模式：组合刚结束的 Enter 延迟到宿主 IME 守卫窗口之后再重放。 */
      if (!event.shiftKey) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (inGrace) {
        setTimeout(() => replayEnter(composer, { repeat: event.repeat }), COMPOSITION_GRACE_MS + 2);
        return;
      }
      replayEnter(composer, { repeat: event.repeat });
    }

    /**
     * 启动：只挂一个捕获阶段的 keydown。
     */
    function onKeyUpCapture(event) {
      if (!swallowKeyUp) return;
      swallowKeyUp = false;
      if (isEnterKey(event)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    function startRuntime() {
      window.addEventListener('keydown', onKeyDownCapture, true);
      window.addEventListener('keyup', onKeyUpCapture, true);
      /* 全局观察：必须在任何按键之前就开始记录，否则宿主先插的换行抓不到。 */
      observer.observe(document.documentElement, {
        childList: true,
        subtree: true,
        characterData: true,
      });
      observer.takeRecords();
      document.addEventListener('compositionend', () => { composing = false; composingEndedAt = Date.now(); }, true);
      document.addEventListener('compositionstart', () => { composing = true; composingEndedAt = 0; }, true);
    }


    function Switch({ checked, onChange }) {
      return h('button', {
        type: 'button', role: 'switch', 'aria-checked': checked,
        onClick: () => onChange(!checked),
        style: {
          width: 46, height: 26, borderRadius: 999, border: 0, cursor: 'pointer',
          background: checked ? 'var(--dsw-alias-brand-primary, #4d6bfe)' : 'rgba(128,128,128,.32)',
          position: 'relative', transition: 'background .16s', flex: 'none',
        },
      }, h('span', {
        style: {
          position: 'absolute', top: 3, left: checked ? 23 : 3, width: 20, height: 20,
          borderRadius: 999, background: '#fff', transition: 'left .16s',
          boxShadow: '0 1px 3px rgba(0,0,0,.3)',
        },
      }));
    }

    function Row({ title, desc, checked, onChange }) {
      return h('div', {
        style: {
          display: 'flex', alignItems: 'flex-start', gap: 16, padding: '14px 0',
          borderTop: '1px solid ' + LINE,
        },
      },
        h('div', { style: { flex: 1, minWidth: 0 } },
          h('div', { style: { fontSize: 14, fontWeight: 600, marginBottom: 4 } }, title),
          h('div', { style: { fontSize: 12.5, color: MUTED, lineHeight: 1.65 } }, desc),
        ),
        h(Switch, { checked, onChange }),
      );
    }

    function Icon({ size = 16 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round',
      },
        h('polyline', { key: 'a', points: '9 10 4 15 9 20' }),
        h('path', { key: 'b', d: 'M20 4v7a4 4 0 0 1-4 4H4' }),
      );
    }

    /** 「觉得好用点个 Star」：所有插件设置页统一的仓库入口。 */
    function RepoInvite() {
      return h('div', {
        style: {
          marginTop: 18, paddingTop: 14, borderTop: '1px solid ' + LINE,
          display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
          fontSize: 12.5, color: MUTED,
        },
      },
        h('span', { style: { color: '#f5a623' } }, '\u2605'),
        h('span', null, '觉得好用的话，点个 Star 吧'),
        h('a', {
          href: 'https://github.com/KunKun24/dsh-enter-newline',
          target: '_blank',
          rel: 'noopener noreferrer',
          style: { color: BRAND, textDecoration: 'none' },
        }, 'GitHub 仓库'),
        h('span', { style: { marginLeft: 'auto', color: MUTED, fontSize: 11.5 } },
          '已加载 v' + VERSION)
      );
    }

    function Segmented({ value, onChange }) {
      const items = [
        { v: 'newline', t: 'Enter 换行' },
        { v: 'send', t: 'Enter 发送' },
        { v: 'off', t: '关闭' },
      ];
      return h('div', {
        style: {
          display: 'inline-flex', flex: 'none', borderRadius: 10, overflow: 'hidden',
          border: '1px solid ' + LINE, background: 'transparent',
        },
      }, items.map((it) => {
        const active = it.v === value;
        return h('button', {
          key: it.v,
          type: 'button',
          'aria-pressed': active,
          onClick: () => onChange(it.v),
          style: {
            border: 0, cursor: 'pointer', padding: '7px 12px', fontSize: 12.5,
            fontWeight: active ? 600 : 500,
            color: active ? BRAND : 'inherit',
            background: active ? 'rgba(77,107,254,.14)' : 'transparent',
            whiteSpace: 'nowrap',
          },
        }, it.t);
      }));
    }

    const VERSION = '1.2.11';
    const REPO_SLUG = 'KunKun24/dsh-enter-newline';

    function compareVersions(a, b) {
      const pa = String(a || '').replace(/^v/, '').split('.').map((x) => Number(x) || 0);
      const pb = String(b || '').replace(/^v/, '').split('.').map((x) => Number(x) || 0);
      for (let i = 0; i < 3; i += 1) {
        const d = (pa[i] || 0) - (pb[i] || 0);
        if (d) return d > 0 ? 1 : -1;
      }
      return 0;
    }

    function UpdateBadge() {
      const [latest, setLatest] = useState('');
      useEffect(() => {
        const key = 'dsh-update:' + REPO_SLUG;
        try {
          const cached = JSON.parse(window.localStorage.getItem(key) || 'null');
          if (cached && Date.now() - cached.at < 6 * 3600 * 1000) {
            if (compareVersions(cached.latest, VERSION) > 0) setLatest(cached.latest);
            return;
          }
        } catch (e) { /* ignore */ }
        fetch('https://api.github.com/repos/' + REPO_SLUG + '/releases/latest', {
          headers: { accept: 'application/vnd.github+json' },
        }).then((r) => (r.ok ? r.json() : null)).then((d) => {
          const tag = String((d && d.tag_name) || '').replace(/^v/, '');
          if (!tag) return;
          try { window.localStorage.setItem(key, JSON.stringify({ at: Date.now(), latest: tag })); } catch (e) {}
          if (compareVersions(tag, VERSION) > 0) setLatest(tag);
        }).catch(() => {});
      }, []);
      if (!latest) return null;
      return h('a', {
        href: 'https://github.com/' + REPO_SLUG + '/releases/latest',
        target: '_blank',
        rel: 'noopener noreferrer',
        style: {
          display: 'inline-block', marginTop: 8, fontSize: 11.5, padding: '2px 8px',
          borderRadius: 999, textDecoration: 'none', color: '#1a7f37',
          background: 'rgba(46,160,67,.12)', border: '1px solid rgba(46,160,67,.3)',
        },
      }, 'v' + latest + ' 可用');
    }

    function Panel() {
      const [view, setView] = useState(() => Object.assign({}, settings));
      useEffect(() => {
        const fn = (next) => setView(Object.assign({}, next));
        listeners.add(fn);
        return () => { listeners.delete(fn); };
      }, []);
      return h('div', { style: { padding: '20px 22px', maxWidth: 720, margin: '0 auto' } },
        h('div', { style: { marginBottom: 18 } },
          h('div', { style: { fontSize: 17, fontWeight: 600, marginBottom: 4 } }, '换行设置'),
          h('div', { style: { fontSize: 12.5, color: MUTED, lineHeight: 1.6 } },
            '只影响你自己的浏览器。'),
          h(UpdateBadge, null),
        ),
        h('div', {
          style: {
            display: 'flex', alignItems: 'flex-start', gap: 16, padding: '14px 0',
            borderTop: '1px solid ' + LINE,
          },
        },
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { style: { fontSize: 14, fontWeight: 600, marginBottom: 4 } }, '发送方式'),
            h('div', { style: { fontSize: 12.5, color: MUTED, lineHeight: 1.65 } },
              'Enter 换行：写多段话时不会误发（Shift+Enter 也换行）。',
              'Enter 发送：dsh 默认行为，Shift+Enter 改为直接发送。',
              '关闭：完全不拦截键盘。'),
          ),
          h(Segmented, {
            value: view.scoped ? (view.overrides[workspaceKey()] || view.mode) : view.mode,
            onChange: (value) => {
              if (view.scoped) setWorkspaceMode(value);
              else updateSettings({ mode: value });
            },
          }),
        ),
        h(Row, {
          title: '按工作区分别设置',
          desc: '开启后每个工作区记住自己的发送方式；关闭则所有工作区共用上面这一项。',
          checked: view.scoped,
          onChange: (value) => updateSettings({ scoped: value }),
        }),
        h('div', {
          style: {
            marginTop: 16, padding: '12px 14px', borderRadius: 10,
            border: '1px dashed ' + LINE, fontSize: 12.5, lineHeight: 1.7, color: MUTED,
          },
        },
          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '说明'),
          '设置保存在本机（localStorage: dsh-enter-newline）。',
          view.scoped ? '当前工作区：' + currentWorkspace().name + '（' + currentWorkspace().id.slice(0, 8) + '），只对这里生效。' : '',
          '只作用于聊天输入框，不影响会话改名、设置页等其他输入框；',
          '中文输入法组合过程中按 Enter 不会被拦截。',
        ),
        h(RepoInvite, { key: 'repo' }),
      );
    }

    function apply(ctx) {
      startRuntime();
      // The keyboard rewrite is pure DOM; the settings panel is a bonus. A host
      // without these slots must keep Enter/Shift+Enter behaviour working.
      try {
      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register(
          { name: 'sidebar.panellist', id: NS, order: 17, locale: NS, label: () => '换行设置' },
          Icon,
        ),
      );
      ctx.slots.inject('main', () =>
        ctx.slots.register({ name: 'main', key: NS, locale: NS }, Panel),
      );
      } catch {}
    }

    return { apply, inject: ['slots'] };
  },
});
