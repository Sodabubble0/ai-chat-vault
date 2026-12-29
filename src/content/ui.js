(function () {
  const NS = (window.__AI_VAULT__ = window.__AI_VAULT__ || {});

  const BTN_STYLES = `
    :host {
      display: inline-flex !important;
      align-items: center !important;
      flex-shrink: 0 !important;
      position: relative !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif !important;
      vertical-align: middle !important;
      visibility: visible !important;
      opacity: 1 !important;
      pointer-events: auto !important;
      z-index: 20 !important;
    }
    .wrap {
      display: inline-flex;
      align-items: center;
      border-radius: 999px;
      border: 1px solid rgba(15, 23, 42, 0.16);
      background: rgba(255, 255, 255, 0.92);
      color: #374151;
      box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
      overflow: visible;
      position: relative;
      transition: border-color 0.15s, background 0.15s, color 0.15s, box-shadow 0.15s;
    }
    .wrap.theme-dark {
      border-color: rgba(255, 255, 255, 0.2);
      background: rgba(39, 39, 42, 0.92);
      color: #e4e4e7;
    }
    .wrap:hover {
      border-color: #10a37f;
      background: rgba(16, 163, 127, 0.1);
      color: #0f766e;
    }
    .wrap.theme-dark:hover {
      border-color: #34d399;
      background: rgba(16, 163, 127, 0.22);
      color: #6ee7b7;
    }
    .wrap.saved {
      border-color: rgba(16, 163, 127, 0.55);
      background: rgba(16, 163, 127, 0.12);
      color: #0d9488;
    }
    .wrap.theme-dark.saved {
      border-color: rgba(52, 211, 153, 0.55);
      background: rgba(16, 163, 127, 0.22);
      color: #6ee7b7;
    }
    button {
      border: none;
      background: transparent;
      color: inherit;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      line-height: 1;
      padding: 5px 8px;
      white-space: nowrap;
    }
    button:disabled {
      opacity: 0.6;
      cursor: wait;
    }
    .main-btn {
      padding-left: 9px;
      padding-right: 6px;
    }
    .divider {
      width: 1px;
      height: 12px;
      background: rgba(128, 128, 128, 0.28);
    }
    .more-btn {
      padding: 5px 7px 5px 5px;
      font-size: 10px;
    }
    .star-icon {
      width: 13px;
      height: 13px;
      flex-shrink: 0;
    }
    .menu {
      position: absolute;
      bottom: calc(100% + 6px);
      left: 0;
      min-width: 192px;
      background: #1f2937;
      color: #f9fafb;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 10px;
      padding: 5px;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35);
      display: none;
      flex-direction: column;
      gap: 2px;
      z-index: 9999;
    }
    .menu.open {
      display: flex;
    }
    .menu-item {
      width: 100%;
      justify-content: flex-start;
      padding: 7px 10px;
      border-radius: 7px;
      font-size: 12.5px;
      color: #f3f4f6;
      text-align: left;
    }
    .menu-item:hover {
      background: rgba(16, 163, 127, 0.25);
      color: #ffffff;
    }
    .menu-sep {
      height: 1px;
      background: rgba(255, 255, 255, 0.1);
      margin: 3px 4px;
    }
  `;

  const TOAST_STYLES = `
    :host {
      position: fixed;
      right: 22px;
      bottom: 22px;
      z-index: 2147483647;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    }
    .card {
      width: 340px;
      background: #18181b;
      color: #f4f4f5;
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 14px;
      padding: 14px 16px;
      box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);
      animation: slideIn 0.2s ease-out;
    }
    @keyframes slideIn {
      from { opacity: 0; transform: translateY(14px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 10px;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 13.5px;
      font-weight: 600;
      color: #34d399;
    }
    .title-row.error { color: #f87171; }
    .close-btn {
      background: transparent;
      border: none;
      color: #9ca3af;
      font-size: 16px;
      cursor: pointer;
      padding: 2px 6px;
      border-radius: 6px;
    }
    .close-btn:hover { background: rgba(255,255,255,0.1); color: #fff; }
    .badges {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-bottom: 10px;
    }
    .badge {
      font-size: 11px;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(16, 163, 127, 0.18);
      color: #6ee7b7;
      border: 1px solid rgba(16, 163, 127, 0.35);
    }
    .field {
      margin-bottom: 8px;
    }
    .field label {
      display: block;
      font-size: 11.5px;
      color: #a1a1aa;
      margin-bottom: 4px;
    }
    .field input {
      width: 100%;
      box-sizing: border-box;
      background: #27272a;
      border: 1px solid #3f3f46;
      color: #fafafa;
      border-radius: 8px;
      padding: 6px 9px;
      font-size: 12.5px;
      outline: none;
    }
    .field input:focus {
      border-color: #10a37f;
    }
    .actions {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 10px;
    }
    .btn {
      border-radius: 8px;
      padding: 6px 12px;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      border: 1px solid transparent;
    }
    .btn-primary {
      background: #10a37f;
      color: #fff;
    }
    .btn-primary:hover { background: #0d8c6d; }
    .btn-ghost {
      background: #27272a;
      color: #e4e4e7;
      border-color: #3f3f46;
    }
    .btn-ghost:hover { background: #3f3f46; }
    .msg-only {
      font-size: 13px;
      color: #e4e4e7;
      line-height: 1.5;
    }
  `;

  function starSvg(filled) {
    return filled
      ? `<svg class="star-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>`
      : `<svg class="star-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`;
  }

  let openMenuRef = null;
  document.addEventListener('click', () => {
    if (openMenuRef) {
      openMenuRef.classList.remove('open');
      openMenuRef = null;
    }
  });

  NS.createTurnButton = function ({ isSaved, theme = 'light', onSaveQa, onSaveAnswer, onSaveConversation, onOpenLibrary }) {
    const host = document.createElement('span');
    host.className = 'ai-vault-injected';
    host.setAttribute('data-ai-vault-ui', '1');

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = BTN_STYLES;

    const wrap = document.createElement('div');
    wrap.className = `wrap${theme === 'dark' ? ' theme-dark' : ''}${isSaved ? ' saved' : ''}`;

    const mainBtn = document.createElement('button');
    mainBtn.type = 'button';
    mainBtn.className = 'main-btn';
    mainBtn.title = '一键收藏此问答对（提问 + 回答）到本地收藏馆';

    const divider = document.createElement('span');
    divider.className = 'divider';

    const moreBtn = document.createElement('button');
    moreBtn.type = 'button';
    moreBtn.className = 'more-btn';
    moreBtn.title = '更多收藏选项';
    moreBtn.textContent = '▾';

    const menu = document.createElement('div');
    menu.className = 'menu';

    function makeItem(label, handler) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'menu-item';
      b.textContent = label;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        menu.classList.remove('open');
        openMenuRef = null;
        handler();
      });
      return b;
    }

    menu.appendChild(makeItem('★ 收藏问答对（提问 + 回答）', onSaveQa));
    menu.appendChild(makeItem('☆ 仅收藏此条回答', onSaveAnswer));
    menu.appendChild(makeItem('📚 收藏整篇对话', onSaveConversation));
    const sep = document.createElement('div');
    sep.className = 'menu-sep';
    menu.appendChild(sep);
    menu.appendChild(makeItem('🗂️ 打开本地收藏馆 ↗', onOpenLibrary));

    wrap.appendChild(mainBtn);
    wrap.appendChild(divider);
    wrap.appendChild(moreBtn);
    wrap.appendChild(menu);

    shadow.appendChild(style);
    shadow.appendChild(wrap);

    function setState(state) {
      // state: 'idle' | 'saving' | 'saved'
      if (state === 'saving') {
        mainBtn.disabled = true;
        moreBtn.disabled = true;
        mainBtn.innerHTML = `${starSvg(false)}<span>保存中...</span>`;
      } else if (state === 'saved') {
        mainBtn.disabled = false;
        moreBtn.disabled = false;
        wrap.classList.add('saved');
        mainBtn.innerHTML = `${starSvg(true)}<span>已收藏</span>`;
      } else {
        mainBtn.disabled = false;
        moreBtn.disabled = false;
        wrap.classList.remove('saved');
        mainBtn.innerHTML = `${starSvg(false)}<span>收藏</span>`;
      }
    }

    setState(isSaved ? 'saved' : 'idle');

    // Prevent host page delegated handlers from swallowing pointer/mouse events
    ['pointerdown', 'mousedown'].forEach((evt) => {
      wrap.addEventListener(evt, (e) => e.stopPropagation());
    });

    mainBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onSaveQa();
    });

    moreBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const willOpen = !menu.classList.contains('open');
      if (openMenuRef && openMenuRef !== menu) {
        openMenuRef.classList.remove('open');
      }
      menu.classList.toggle('open', willOpen);
      openMenuRef = willOpen ? menu : null;
    });

    function setTheme(nextTheme) {
      wrap.classList.toggle('theme-dark', nextTheme === 'dark');
    }

    return { host, setState, setTheme };
  };

  let activeToastHost = null;
  let toastDismissTimer = null;

  function dismissToast() {
    if (toastDismissTimer) {
      clearTimeout(toastDismissTimer);
      toastDismissTimer = null;
    }
    if (activeToastHost) {
      activeToastHost.remove();
      activeToastHost = null;
    }
  }

  NS.showToastMessage = function (message, isError = false) {
    dismissToast();
    const host = document.createElement('div');
    host.setAttribute('data-ai-vault-ui', '1');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = TOAST_STYLES;

    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="header">
        <div class="title-row ${isError ? 'error' : ''}">${isError ? '⚠ 提示' : '✓ AI 对话收藏馆'}</div>
        <button type="button" class="close-btn">×</button>
      </div>
      <div class="msg-only"></div>
    `;
    card.querySelector('.msg-only').textContent = message;
    card.querySelector('.close-btn').addEventListener('click', dismissToast);

    shadow.appendChild(style);
    shadow.appendChild(card);
    document.body.appendChild(host);
    activeToastHost = host;
    toastDismissTimer = setTimeout(dismissToast, 3500);
  };

  /**
   * Rich non-blocking toast after saving: shows captured fidelity badges, storage target & quick title/tags edit
   */
  NS.showSavedToast = function ({
    record,
    isUpdate,
    storageMode,
    folderName,
    stagedNeedsAuth,
    onUpdateMeta,
    onOpenLibrary
  }) {
    dismissToast();
    const host = document.createElement('div');
    host.setAttribute('data-ai-vault-ui', '1');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = TOAST_STYLES;

    const f = record.features || {};
    const badges = [];
    if (f.hasMath) badges.push('✓ LaTeX 公式');
    if (f.hasSvg) badges.push('✓ 流程图/SVG');
    if (f.hasCode) badges.push('✓ 代码高亮');
    if (f.hasImage) badges.push('✓ 图片本地化');
    if (f.hasTable) badges.push('✓ 表格');
    if (f.hasThinking) badges.push('✓ 深度思考');
    if (!badges.length) badges.push('✓ 原样排版');

    let headerTitle = isUpdate ? '★ 已更新本地收藏' : '★ 已保存到本地收藏馆';
    let subNotice = '';
    if ((storageMode === 'native' || storageMode === 'folder') && folderName) {
      headerTitle = `★ 已直接存入「${folderName}」`;
    } else if (stagedNeedsAuth && folderName) {
      headerTitle = '★ 已暂存（待恢复文件夹授权）';
      subNotice = `浏览器重启后需打开收藏馆点一下授权，此条将自动移入「${folderName}」并清空暂存。`;
    }

    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="header">
        <div class="title-row"></div>
        <button type="button" class="close-btn" title="关闭">×</button>
      </div>
      <div class="sub-notice" style="display:none;font-size:11.5px;color:#fbbf24;margin:-4px 0 8px;line-height:1.45;"></div>
      <div class="badges"></div>
      <div class="field">
        <label>标题</label>
        <input type="text" class="inp-title" />
      </div>
      <div class="field">
        <label>标签（逗号或空格分隔）</label>
        <input type="text" class="inp-tags" placeholder="例如：算法, 架构图, 面试" />
      </div>
      <div class="actions">
        <button type="button" class="btn btn-ghost btn-open">${stagedNeedsAuth ? '去授权落盘 ↗' : '在收藏馆查看 ↗'}</button>
        <button type="button" class="btn btn-primary btn-save">保存标签</button>
      </div>
    `;

    card.querySelector('.title-row').textContent = headerTitle;
    if (subNotice) {
      const sn = card.querySelector('.sub-notice');
      sn.textContent = subNotice;
      sn.style.display = 'block';
    }

    const badgesEl = card.querySelector('.badges');
    badges.forEach((b) => {
      const span = document.createElement('span');
      span.className = 'badge';
      span.textContent = b;
      badgesEl.appendChild(span);
    });

    const titleInput = card.querySelector('.inp-title');
    const tagsInput = card.querySelector('.inp-tags');
    titleInput.value = record.title || '';
    tagsInput.value = (record.tags || []).join(', ');

    let hovering = false;
    function scheduleAutoHide(ms = 6000) {
      if (toastDismissTimer) clearTimeout(toastDismissTimer);
      toastDismissTimer = setTimeout(() => {
        if (!hovering && document.activeElement !== host) dismissToast();
      }, ms);
    }

    card.addEventListener('mouseenter', () => {
      hovering = true;
      if (toastDismissTimer) clearTimeout(toastDismissTimer);
    });
    card.addEventListener('mouseleave', () => {
      hovering = false;
      scheduleAutoHide(3500);
    });
    card.querySelector('.close-btn').addEventListener('click', dismissToast);

    card.querySelector('.btn-open').addEventListener('click', () => {
      dismissToast();
      onOpenLibrary(record.id);
    });

    const saveBtn = card.querySelector('.btn-save');
    saveBtn.addEventListener('click', async () => {
      const newTitle = titleInput.value.trim() || record.title;
      const newTags = tagsInput.value
        .split(/[,，\s]+/)
        .map((s) => s.replace(/^#/, '').trim())
        .filter(Boolean);
      saveBtn.textContent = '保存中...';
      await onUpdateMeta(record.id, { title: newTitle, tags: [...new Set(newTags)] });
      saveBtn.textContent = '已更新 ✓';
      setTimeout(dismissToast, 900);
    });

    shadow.appendChild(style);
    shadow.appendChild(card);
    document.body.appendChild(host);
    activeToastHost = host;
    scheduleAutoHide(6500);
  };
})();
