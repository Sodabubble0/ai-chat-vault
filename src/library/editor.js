/**
 * Yuque-style WYSIWYG Rich Text Editor Engine
 * - Preserves high-fidelity ChatGPT KaTeX formulas & Mermaid/SVG diagrams as atomic islands
 * - Supports Bold / Italic / Underline / Strike / Inline Code / Text Color / Multi-color Highlighter
 * - Supports Headings H1~H4, Lists, Todo Checklists, Blockquote, Callout Boxes, Tables (with row/col controls)
 * - Supports Markdown input shortcuts (# , - , 1. , [] , > , ---) and "/" Slash Command Menu
 * - Supports clipboard image paste (Ctrl+V -> Base64) and local image insert
 * - Double-click any LaTeX formula or Mermaid diagram to edit live offline!
 */

const SLASH_COMMANDS = [
  { id: 'mermaid', label: '◈ Mermaid 流程图 / 架构图', hint: '图表' },
  { id: 'math', label: '∑ LaTeX 数学公式', hint: '公式' },
  { id: 'h1', label: 'H1 一级标题', hint: '#' },
  { id: 'h2', label: 'H2 二级标题', hint: '##' },
  { id: 'h3', label: 'H3 三级标题', hint: '###' },
  { id: 'callout', label: '💡 高亮提示块 (Callout)', hint: '提示' },
  { id: 'todo', label: '☑ 待办任务清单', hint: 'Todo' },
  { id: 'code', label: '</> 代码块', hint: 'Code' },
  { id: 'table', label: '⊞ 插入表格', hint: 'Table' },
  { id: 'quote', label: '“ 引用块', hint: '>' },
  { id: 'image', label: '🖼 插入本地图片', hint: 'Image' },
  { id: 'hr', label: '— 分割线', hint: '---' }
];

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function createNotebookEditor({
  canvasEl,
  titleEl,
  toolbarEl,
  modals,
  onContentChange,
  showToast
}) {
  let active = false;
  let savedRange = null;
  let slashOpen = false;
  let slashActiveIdx = 0;
  let slashRange = null;
  let activeTableCell = null;

  const headingSelect = document.getElementById('tbHeadingSelect');
  const formatPainterBtn = document.getElementById('tbFormatPainterBtn');
  const foreColorBar = document.getElementById('foreColorBar');
  const hlColorBar = document.getElementById('hlColorBar');
  const insertImageInput = document.getElementById('insertImageInput');
  const slashMenu = document.getElementById('slashMenu');
  const slashMenuList = document.getElementById('slashMenuList');
  const tableFloatBar = document.getElementById('tableFloatBar');

  // ==================== Format Painter State (Single & Continuous Lock) ====================
  let painterState = null; // { locked: boolean, styles: {...}, activatedAt: number }

  function isTransparentColor(c) {
    if (!c) return true;
    const s = c.replace(/\s+/g, '').toLowerCase();
    return s === 'transparent' || s === 'rgba(0,0,0,0)';
  }

  /**
   * Locate the actual visible text element inside a Selection Range
   * (avoids reading an outer <p> when selection starts at the boundary of <strong>/<mark>/<span>).
   */
  function getSampleElementFromRange(range) {
    if (!range) return null;
    if (range.collapsed) {
      const n = range.startContainer;
      return n.nodeType === 1 ? n : n.parentElement;
    }

    // If startContainer is a Text node with characters remaining inside the range, use it directly
    if (
      range.startContainer.nodeType === Node.TEXT_NODE &&
      range.startOffset < (range.startContainer.nodeValue || '').length
    ) {
      const sliced = range.startContainer.nodeValue.slice(range.startOffset);
      if (sliced.trim().length > 0) {
        return range.startContainer.parentElement;
      }
    }

    // Otherwise walk text nodes inside the commonAncestorContainer to find the first non-empty text intersecting the range
    const root =
      range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement || canvasEl;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const val = node.nodeValue || '';
      if (!val.trim()) continue;
      // Skip boundary text nodes where 0 characters are actually inside the range
      if (node === range.startContainer && range.startOffset >= val.length) continue;
      if (node === range.endContainer && range.endOffset <= 0) continue;
      try {
        if (range.intersectsNode(node)) {
          return node.parentElement;
        }
      } catch (_) {}
    }

    const fallback = range.startContainer;
    return fallback.nodeType === 1 ? fallback : fallback.parentElement;
  }

  function describeSampledFormat(st) {
    const parts = [];
    if (st.blockTag && st.blockTag !== 'P') parts.push(st.blockTag.replace('H', '标题'));
    if (st.isBold && st.blockTag === 'P') parts.push('加粗');
    if (st.isItalic) parts.push('斜体');
    if (st.isUnderline) parts.push('下划线');
    if (st.isStrike) parts.push('删除线');
    if (st.isInlineCode) parts.push('行内代码');
    if (st.foreColor) parts.push('文字色');
    if (st.bgColor) parts.push('荧光高亮');
    return parts.length ? parts.join(' + ') : '普通正文';
  }

  function sampleCurrentFormat() {
    const sel = window.getSelection();
    let range = null;
    if (sel && sel.rangeCount > 0 && canvasEl.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      range = sel.getRangeAt(0).cloneRange();
    } else if (savedRange && canvasEl.contains(savedRange.commonAncestorContainer)) {
      range = savedRange.cloneRange();
      restoreSelection();
    }
    if (!range) return null;

    const el = getSampleElementFromRange(range);
    if (!el || !canvasEl.contains(el)) return null;

    const cs = getComputedStyle(el);
    const canvasCs = getComputedStyle(canvasEl);

    // Detect block tag (H1~H4 or P)
    const blockEl = el.closest('h1, h2, h3, h4, p, blockquote, li');
    const blockTag =
      blockEl && ['H1', 'H2', 'H3', 'H4', 'P'].includes(blockEl.tagName) ? blockEl.tagName : 'P';

    // Detect inline background highlight by walking inline wrappers (e.g. <mark>, <span style="background-color:...">)
    let bgColor = '';
    let cur = el;
    let steps = 0;
    while (cur && cur !== canvasEl && steps < 6) {
      const tag = cur.tagName;
      if (['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'LI', 'TD', 'TH', 'BLOCKQUOTE'].includes(tag)) break;
      const curBg = getComputedStyle(cur).backgroundColor;
      if (!isTransparentColor(curBg) && curBg !== canvasCs.backgroundColor) {
        bgColor = curBg;
        break;
      }
      cur = cur.parentElement;
      steps++;
    }

    const fontWeightNum = parseInt(cs.fontWeight, 10);
    const isHeading = ['H1', 'H2', 'H3', 'H4'].includes(blockTag);
    const isBold =
      Boolean(el.closest('b, strong')) ||
      (!isHeading && (cs.fontWeight === 'bold' || (!isNaN(fontWeightNum) && fontWeightNum >= 600))) ||
      (!isHeading && (() => { try { return document.queryCommandState('bold'); } catch (_) { return false; } })());
    const isItalic =
      Boolean(el.closest('i, em')) ||
      cs.fontStyle === 'italic' ||
      (() => { try { return document.queryCommandState('italic'); } catch (_) { return false; } })();
    const textDec = (cs.textDecorationLine || cs.textDecoration || '').toLowerCase();
    const isUnderline =
      Boolean(el.closest('u')) ||
      textDec.includes('underline') ||
      (() => { try { return document.queryCommandState('underline'); } catch (_) { return false; } })();
    const isStrike =
      Boolean(el.closest('s, strike, del')) ||
      textDec.includes('line-through') ||
      (() => { try { return document.queryCommandState('strikeThrough'); } catch (_) { return false; } })();
    const isInlineCode = Boolean(el.closest('code')) && !el.closest('pre');
    const foreColor = cs.color && cs.color !== canvasCs.color ? cs.color : '';

    return {
      blockTag,
      isBold,
      isItalic,
      isUnderline,
      isStrike,
      isInlineCode,
      foreColor,
      bgColor
    };
  }

  function exitFormatPainter() {
    painterState = null;
    if (formatPainterBtn) {
      formatPainterBtn.classList.remove('active', 'painter-locked');
    }
    canvasEl.classList.remove('painter-mode');
  }

  function activateFormatPainter(locked = false) {
    // Sample synchronously RIGHT NOW before user moves the mouse!
    const sampled = sampleCurrentFormat();
    if (!sampled) {
      showToast('请先选中或将光标放在要复制格式的文字上');
      return;
    }
    painterState = { locked, styles: sampled, activatedAt: Date.now() };
    if (formatPainterBtn) {
      formatPainterBtn.classList.toggle('active', !locked);
      formatPainterBtn.classList.toggle('painter-locked', locked);
    }
    canvasEl.classList.add('painter-mode');
    const desc = describeSampledFormat(sampled);
    showToast(
      locked
        ? `格式刷已锁定（${desc}）：可连续拖选刷多处，按 Esc 退出`
        : `已拾取「${desc}」：拖动选中目标文字即可刷上`
    );
  }

  function applySampledFormatToSelection() {
    if (!painterState || !painterState.styles) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!canvasEl.contains(range.commonAncestorContainer)) return;

    const st = painterState.styles;
    const isCollapsed = sel.isCollapsed;
    const targetEl = getSampleElementFromRange(range);
    const block = targetEl ? targetEl.closest('h1, h2, h3, h4, p') : null;

    try {
      document.execCommand('styleWithCSS', false, true);
    } catch (_) {}

    if (isCollapsed) {
      // Single click inside a paragraph applies block heading level (H1~H4 / P)
      if (st.blockTag && ['H1', 'H2', 'H3', 'H4', 'P'].includes(st.blockTag)) {
        document.execCommand('formatBlock', false, st.blockTag);
      }
    } else {
      const selectedText = sel.toString().trim();
      const blockText = block ? (block.textContent || '').trim() : '';
      const coversMostOfBlock =
        Boolean(block) &&
        blockText.length > 0 &&
        selectedText.length >= Math.max(1, blockText.length * 0.65);

      // 1. Clear old inline formatting on selected range
      document.execCommand('removeFormat', false, null);
      if (targetEl) {
        const existingMark = targetEl.closest('mark');
        if (existingMark && canvasEl.contains(existingMark)) {
          existingMark.style.backgroundColor = 'transparent';
        }
      }

      // 2. Apply block heading tag if source is a heading (or resetting a heading back to P) and selection covers most of the block
      const targetIsHeading = Boolean(block && ['H1', 'H2', 'H3', 'H4'].includes(block.tagName));
      if (coversMostOfBlock && (st.blockTag !== 'P' || targetIsHeading)) {
        document.execCommand('formatBlock', false, st.blockTag);
      }

      // 3. Apply inline formatting
      if (st.isInlineCode) {
        const text = sel.toString();
        const code = document.createElement('code');
        code.textContent = text;
        const r = sel.getRangeAt(0);
        r.deleteContents();
        r.insertNode(code);
        const after = document.createRange();
        after.setStartAfter(code);
        after.collapse(true);
        sel.removeAllRanges();
        sel.addRange(after);
      } else {
        // Re-check command states after removeFormat/formatBlock
        const applyBold = st.isBold || (st.blockTag !== 'P' && !coversMostOfBlock);
        if (applyBold && !document.queryCommandState('bold')) {
          document.execCommand('bold', false, null);
        }
        if (st.isItalic && !document.queryCommandState('italic')) {
          document.execCommand('italic', false, null);
        }
        if (st.isUnderline && !document.queryCommandState('underline')) {
          document.execCommand('underline', false, null);
        }
        if (st.isStrike && !document.queryCommandState('strikeThrough')) {
          document.execCommand('strikeThrough', false, null);
        }
        if (st.foreColor) {
          document.execCommand('foreColor', false, st.foreColor);
        }
        if (st.bgColor) {
          document.execCommand('hiliteColor', false, st.bgColor);
        }
      }
    }

    syncToolbarState();
    notifyChange();

    if (!painterState.locked) {
      exitFormatPainter();
      showToast('已应用格式 ✓');
    }
  }

  if (formatPainterBtn) {
    // Immediate synchronous sampling on click (zero setTimeout delay!)
    formatPainterBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      // If clicked again within 400ms (double-click gesture), upgrade to continuous locked mode
      if (painterState && !painterState.locked && Date.now() - painterState.activatedAt < 450) {
        painterState.locked = true;
        formatPainterBtn.classList.remove('active');
        formatPainterBtn.classList.add('painter-locked');
        showToast(`格式刷已锁定（${describeSampledFormat(painterState.styles)}）：可连续刷多处，按 Esc 退出`);
        return;
      }
      if (painterState) {
        exitFormatPainter();
        showToast('已退出格式刷');
      } else {
        activateFormatPainter(false);
      }
    });
  }

  // Listen on document mouseup so dragging past line edges still triggers Format Painter!
  let painterMouseDownInCanvas = false;
  canvasEl.addEventListener('mousedown', () => {
    painterMouseDownInCanvas = true;
  });
  document.addEventListener('mouseup', () => {
    if (!active || !painterState || !painterMouseDownInCanvas) {
      painterMouseDownInCanvas = false;
      return;
    }
    painterMouseDownInCanvas = false;
    setTimeout(() => applySampledFormatToSelection(), 15);
  });

  // ==================== Selection Save / Restore ====================
  function saveSelection() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (canvasEl.contains(range.commonAncestorContainer)) {
      savedRange = range.cloneRange();
    }
  }

  function restoreSelection() {
    canvasEl.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRange && canvasEl.contains(savedRange.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRange);
    } else {
      const range = document.createRange();
      range.selectNodeContents(canvasEl);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }

  function insertNodeAtSelection(node, appendTrailingParagraph = false) {
    restoreSelection();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) {
      canvasEl.appendChild(node);
    } else {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(node);

      const afterRange = document.createRange();
      if (appendTrailingParagraph) {
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        node.after(p);
        afterRange.setStart(p, 0);
        afterRange.collapse(true);
      } else {
        const space = document.createTextNode('\u00A0');
        node.after(space);
        afterRange.setStartAfter(space);
        afterRange.collapse(true);
      }
      sel.removeAllRanges();
      sel.addRange(afterRange);
      savedRange = afterRange.cloneRange();
    }
    notifyChange();
  }

  function notifyChange() {
    if (!active) return;
    if (typeof onContentChange === 'function') {
      onContentChange();
    }
  }

  // ==================== Atomic Protection for Math & Diagrams ====================
  function decorateAtomicBlocks(root) {
    // Protect KaTeX display & inline math nodes
    root.querySelectorAll('.katex-display').forEach((el) => {
      el.setAttribute('contenteditable', 'false');
      el.title = '双击编辑 LaTeX 数学公式';
    });
    root.querySelectorAll('.katex').forEach((el) => {
      if (!el.closest('.katex-display')) {
        el.setAttribute('contenteditable', 'false');
        el.title = '双击编辑 LaTeX 数学公式';
      }
    });

    // Protect SVG & Mermaid diagram wrappers and attach hover edit/delete toolbar
    root.querySelectorAll('.vault-diagram-wrap').forEach((wrap) => {
      wrap.setAttribute('contenteditable', 'false');
      wrap.classList.add('vault-mermaid-card');
      if (!wrap.querySelector('.vault-card-actions')) {
        const hasMermaidSrc = Boolean(wrap.getAttribute('data-vault-mermaid'));
        const bar = document.createElement('div');
        bar.className = 'vault-card-actions';
        bar.setAttribute('data-editor-only', '1');
        bar.innerHTML = `
          ${hasMermaidSrc ? '<button type="button" class="vault-card-act-btn" data-card-act="edit-mermaid">✎ 编辑图表</button>' : ''}
          <button type="button" class="vault-card-act-btn" data-card-act="delete-card">🗑 删除</button>
        `;
        wrap.prepend(bar);
      }
    });

    // Protect code block header buttons while keeping <code> editable
    root.querySelectorAll('.vault-code-block').forEach((blk) => {
      const hdr = blk.querySelector('.vault-code-header');
      if (hdr) hdr.setAttribute('contenteditable', 'false');
      const pre = blk.querySelector('pre');
      if (pre) pre.setAttribute('contenteditable', 'true');
    });

    // Protect embedded widget iframes
    root.querySelectorAll('iframe.vault-widget-frame').forEach((ifr) => {
      ifr.setAttribute('contenteditable', 'false');
    });
  }

  function stripEditorArtifacts(root) {
    const clone = root.cloneNode(true);
    clone.querySelectorAll('[data-editor-only="1"]').forEach((el) => el.remove());
    clone.querySelectorAll('[contenteditable]').forEach((el) => el.removeAttribute('contenteditable'));
    // Sync checkbox checked attribute into HTML so saved state persists
    const liveCbs = root.querySelectorAll('.vault-todo-item input[type="checkbox"]');
    const cloneCbs = clone.querySelectorAll('.vault-todo-item input[type="checkbox"]');
    for (let i = 0; i < Math.min(liveCbs.length, cloneCbs.length); i++) {
      if (liveCbs[i].checked) {
        cloneCbs[i].setAttribute('checked', 'checked');
      } else {
        cloneCbs[i].removeAttribute('checked');
      }
    }
    return clone;
  }

  // ==================== Element Builders ====================
  function buildMathElement({ html, tex, displayMode }) {
    const temp = document.createElement('div');
    temp.innerHTML = html;
    const node = temp.firstElementChild;
    if (!node) return document.createTextNode(tex);
    const katexInner = node.classList.contains('katex') ? node : node.querySelector('.katex');
    if (katexInner) {
      katexInner.setAttribute('data-vault-tex', tex);
    }
    node.setAttribute('data-vault-tex', tex);
    node.setAttribute('contenteditable', 'false');
    node.title = '双击编辑 LaTeX 数学公式';
    if (displayMode && !node.classList.contains('katex-display')) {
      const wrap = document.createElement('span');
      wrap.className = 'katex-display';
      wrap.setAttribute('contenteditable', 'false');
      wrap.setAttribute('data-vault-tex', tex);
      wrap.appendChild(node);
      return wrap;
    }
    return node;
  }

  function buildMermaidCard({ svg, code }) {
    const wrap = document.createElement('div');
    wrap.className = 'vault-diagram-wrap vault-diagram-light-canvas vault-mermaid-card';
    wrap.setAttribute('contenteditable', 'false');
    wrap.setAttribute('data-vault-mermaid', code);
    wrap.title = '双击或点击右上角按钮编辑 Mermaid 图表源码';
    wrap.innerHTML = svg;
    const bar = document.createElement('div');
    bar.className = 'vault-card-actions';
    bar.setAttribute('data-editor-only', '1');
    bar.innerHTML = `
      <button type="button" class="vault-card-act-btn" data-card-act="edit-mermaid">✎ 编辑图表</button>
      <button type="button" class="vault-card-act-btn" data-card-act="delete-card">🗑 删除</button>
    `;
    wrap.prepend(bar);
    return wrap;
  }

  function buildCodeBlock(lang = 'python', initialCode = '// 在此输入代码') {
    const wrap = document.createElement('div');
    wrap.className = 'vault-code-block';
    wrap.innerHTML = `
      <div class="vault-code-header" contenteditable="false">
        <span class="vault-code-lang">${escapeAttr(lang)}</span>
        <button type="button" class="vault-copy-btn">复制代码</button>
      </div>
      <pre contenteditable="true"><code class="language-${escapeAttr(lang)}">${escapeAttr(initialCode)}</code></pre>
    `;
    return wrap;
  }

  function buildCallout(type = 'tip', text = '在此输入高亮提示内容...') {
    const icons = { info: 'ℹ️', tip: '💡', warn: '⚠️', danger: '❗' };
    const div = document.createElement('div');
    div.className = 'vault-callout';
    div.setAttribute('data-callout', type);
    div.innerHTML = `
      <span class="vault-callout-icon" contenteditable="false">${icons[type] || '💡'}</span>
      <div class="vault-callout-body"><p>${text}</p></div>
    `;
    return div;
  }

  function buildTodoList(initialText = '待办事项') {
    const ul = document.createElement('ul');
    ul.className = 'vault-todo-list';
    ul.innerHTML = `
      <li class="vault-todo-item">
        <input type="checkbox" contenteditable="false" />
        <span class="vault-todo-text">${initialText}</span>
      </li>
    `;
    return ul;
  }

  function buildTable(rows, cols) {
    const wrap = document.createElement('div');
    wrap.className = 'vault-table-wrap';
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const headTr = document.createElement('tr');
    for (let c = 0; c < cols; c++) {
      const th = document.createElement('th');
      th.textContent = `列 ${c + 1}`;
      headTr.appendChild(th);
    }
    thead.appendChild(headTr);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    for (let r = 1; r < rows; r++) {
      const tr = document.createElement('tr');
      for (let c = 0; c < cols; c++) {
        const td = document.createElement('td');
        td.innerHTML = '<br>';
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    wrap.appendChild(table);
    return wrap;
  }

  // ==================== Insert Dispatcher ====================
  function triggerInsert(kind) {
    closeAllDropdowns();
    hideSlashMenu();

    if (kind === 'math') {
      saveSelection();
      modals.openMathModal({
        initialTex: '',
        displayMode: true,
        onConfirm: (res) => {
          const el = buildMathElement(res);
          insertNodeAtSelection(el, res.displayMode);
        }
      });
      return;
    }

    if (kind === 'mermaid') {
      saveSelection();
      modals.openMermaidModal({
        initialCode: '',
        onConfirm: (res) => {
          const card = buildMermaidCard(res);
          insertNodeAtSelection(card, true);
        }
      });
      return;
    }

    if (kind === 'table') {
      saveSelection();
      modals.openTableModal({
        onConfirm: ({ rows, cols }) => {
          const tbl = buildTable(rows, cols);
          insertNodeAtSelection(tbl, true);
        }
      });
      return;
    }

    if (kind === 'code') {
      const lang = prompt('请输入编程语言（如 python, javascript, cpp, bash, text）：', 'python');
      if (lang === null) return;
      const blk = buildCodeBlock(lang.trim() || 'text', '');
      insertNodeAtSelection(blk, true);
      const code = blk.querySelector('code');
      if (code) {
        const r = document.createRange();
        r.selectNodeContents(code);
        r.collapse(true);
        const s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
      }
      return;
    }

    if (kind === 'callout') {
      const c = buildCallout('tip', '重点提示：在此输入说明文字');
      insertNodeAtSelection(c, true);
      return;
    }

    if (kind === 'todo') {
      const ul = buildTodoList('待办事项');
      insertNodeAtSelection(ul, true);
      return;
    }

    if (kind === 'hr') {
      const hr = document.createElement('hr');
      insertNodeAtSelection(hr, true);
      return;
    }

    if (kind === 'image') {
      saveSelection();
      insertImageInput.click();
      return;
    }

    if (kind === 'h1' || kind === 'h2' || kind === 'h3') {
      restoreSelection();
      document.execCommand('formatBlock', false, kind.toUpperCase());
      notifyChange();
      return;
    }

    if (kind === 'quote') {
      restoreSelection();
      document.execCommand('formatBlock', false, 'BLOCKQUOTE');
      notifyChange();
    }
  }

  insertImageInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    insertImageInput.value = '';
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      const img = document.createElement('img');
      img.src = dataUrl;
      img.alt = file.name || '插入图片';
      insertNodeAtSelection(img, true);
      showToast('已插入本地图片 ✓');
    } catch (err) {
      showToast(`插入图片失败：${err.message}`);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && painterState) {
      exitFormatPainter();
      showToast('已退出格式刷');
    }
  });

  // ==================== Dropdown Helpers ====================
  function closeAllDropdowns() {
    document.querySelectorAll('.dropdown-menu.open').forEach((m) => m.classList.remove('open'));
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.dropdown-wrap')) {
      closeAllDropdowns();
    }
    if (!e.target.closest('#slashMenu')) {
      hideSlashMenu();
    }
    if (!e.target.closest('table') && !e.target.closest('#tableFloatBar')) {
      hideTableFloatBar();
    }
  });

  function bindDropdown(btnId, menuId) {
    const btn = document.getElementById(btnId);
    const menu = document.getElementById(menuId);
    if (!btn || !menu) return;
    btn.addEventListener('mousedown', (e) => {
      e.preventDefault(); // Keep editor selection intact!
      saveSelection();
    });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !menu.classList.contains('open');
      closeAllDropdowns();
      if (willOpen) menu.classList.add('open');
    });
  }

  bindDropdown('tbInsertPlusBtn', 'tbInsertMenu');
  bindDropdown('tbForeColorBtn', 'foreColorMenu');
  bindDropdown('tbHighlightBtn', 'hlColorMenu');

  // ==================== Toolbar Commands ====================
  // Prevent toolbar button mousedown from stealing editor focus
  toolbarEl.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) {
      e.preventDefault();
      saveSelection();
    }
  });

  toolbarEl.querySelectorAll('[data-cmd]').forEach((btn) => {
    btn.addEventListener('click', () => {
      restoreSelection();
      document.execCommand(btn.dataset.cmd, false, null);
      syncToolbarState();
      notifyChange();
    });
  });

  toolbarEl.querySelectorAll('[data-insert]').forEach((btn) => {
    btn.addEventListener('click', () => triggerInsert(btn.dataset.insert));
  });

  toolbarEl.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.dataset.action;
      restoreSelection();
      if (act === 'inlineCode') {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return;
        const text = sel.toString() || 'code';
        const code = document.createElement('code');
        code.textContent = text;
        const r = sel.getRangeAt(0);
        r.deleteContents();
        r.insertNode(code);
        const after = document.createRange();
        after.setStartAfter(code);
        after.collapse(true);
        sel.removeAllRanges();
        sel.addRange(after);
        notifyChange();
      } else if (act === 'blockquote') {
        document.execCommand('formatBlock', false, 'BLOCKQUOTE');
        notifyChange();
      } else if (act === 'link') {
        const url = prompt('请输入链接地址（如 https://...）：', 'https://');
        if (url && url.trim() && url.trim() !== 'https://') {
          document.execCommand('createLink', false, url.trim());
          notifyChange();
        }
      }
    });
  });

  headingSelect.addEventListener('change', () => {
    restoreSelection();
    document.execCommand('formatBlock', false, headingSelect.value);
    notifyChange();
  });

  // Text foreground colors
  document.querySelectorAll('#foreColorMenu .swatch').forEach((sw) => {
    sw.addEventListener('mousedown', (e) => e.preventDefault());
    sw.addEventListener('click', () => {
      const color = sw.dataset.forecolor;
      restoreSelection();
      if (color === 'inherit') {
        document.execCommand('removeFormat', false, null);
      } else {
        document.execCommand('foreColor', false, color);
        foreColorBar.style.background = color;
      }
      closeAllDropdowns();
      notifyChange();
    });
  });

  // Highlighter background colors
  document.querySelectorAll('#hlColorMenu .swatch').forEach((sw) => {
    sw.addEventListener('mousedown', (e) => e.preventDefault());
    sw.addEventListener('click', () => {
      const color = sw.dataset.hlcolor;
      restoreSelection();
      document.execCommand('hiliteColor', false, color);
      if (color === 'transparent') {
        const sel = window.getSelection();
        if (sel && sel.anchorNode) {
          const el = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
          const mark = el ? el.closest('mark') : null;
          if (mark && canvasEl.contains(mark)) {
            mark.style.backgroundColor = 'transparent';
          }
        }
      } else {
        hlColorBar.style.background = color;
      }
      closeAllDropdowns();
      notifyChange();
    });
  });

  function syncToolbarState() {
    if (!active) return;
    toolbarEl.querySelectorAll('[data-cmd]').forEach((btn) => {
      const cmd = btn.dataset.cmd;
      if (['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList'].includes(cmd)) {
        try {
          btn.classList.toggle('active', document.queryCommandState(cmd));
        } catch (_) {}
      }
    });
    const sel = window.getSelection();
    if (sel && sel.anchorNode && canvasEl.contains(sel.anchorNode)) {
      const el = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
      const block = el ? el.closest('h1, h2, h3, h4, p') : null;
      if (block) {
        headingSelect.value = ['H1', 'H2', 'H3', 'H4'].includes(block.tagName) ? block.tagName : 'P';
      }
    }
  }

  // ==================== Slash Command Menu ("/") ====================
  function showSlashMenu(range) {
    slashRange = range.cloneRange();
    slashActiveIdx = 0;
    slashOpen = true;
    renderSlashList();

    const rect = range.getBoundingClientRect();
    const top = Math.min(window.innerHeight - 360, Math.max(60, rect.bottom + 6));
    const left = Math.min(window.innerWidth - 270, Math.max(20, rect.left));
    slashMenu.style.top = `${top}px`;
    slashMenu.style.left = `${left}px`;
    slashMenu.style.display = 'block';
  }

  function hideSlashMenu() {
    slashOpen = false;
    slashRange = null;
    slashMenu.style.display = 'none';
  }

  function renderSlashList() {
    slashMenuList.innerHTML = '';
    SLASH_COMMANDS.forEach((cmd, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `slash-item${idx === slashActiveIdx ? ' active' : ''}`;
      btn.innerHTML = `<span>${cmd.label}</span><span class="muted-hint">${cmd.hint}</span>`;
      btn.addEventListener('mousedown', (e) => e.preventDefault());
      btn.addEventListener('click', () => executeSlashCommand(cmd.id));
      slashMenuList.appendChild(btn);
    });
  }

  function executeSlashCommand(cmdId) {
    // Delete the triggering "/" character first
    if (slashRange && canvasEl.contains(slashRange.startContainer)) {
      const sel = window.getSelection();
      const delRange = slashRange.cloneRange();
      if (delRange.startOffset > 0) {
        delRange.setStart(delRange.startContainer, delRange.startOffset - 1);
      }
      delRange.deleteContents();
      sel.removeAllRanges();
      sel.addRange(delRange);
      savedRange = delRange.cloneRange();
    }
    hideSlashMenu();
    triggerInsert(cmdId);
  }

  // ==================== Markdown Shortcuts & Keyboard Handling ====================
  canvasEl.addEventListener('keydown', (e) => {
    if (!active) return;

    if (e.key === 'Escape' && painterState) {
      e.preventDefault();
      exitFormatPainter();
      showToast('已退出格式刷');
      return;
    }

    // Navigate open slash menu
    if (slashOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        slashActiveIdx = (slashActiveIdx + 1) % SLASH_COMMANDS.length;
        renderSlashList();
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        slashActiveIdx = (slashActiveIdx - 1 + SLASH_COMMANDS.length) % SLASH_COMMANDS.length;
        renderSlashList();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        executeSlashCommand(SLASH_COMMANDS[slashActiveIdx].id);
        return;
      }
      if (e.key === 'Escape' || e.key === 'Backspace') {
        hideSlashMenu();
      }
    }

    // Inline code shortcut Ctrl+E
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      toolbarEl.querySelector('[data-action="inlineCode"]')?.click();
      return;
    }

    // Enter inside a todo item creates next todo item (or exits if empty)
    if (e.key === 'Enter') {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0) {
        const el = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
        const todoItem = el ? el.closest('.vault-todo-item') : null;
        if (todoItem) {
          e.preventDefault();
          const txt = (todoItem.querySelector('.vault-todo-text')?.textContent || '').trim();
          if (!txt) {
            const p = document.createElement('p');
            p.innerHTML = '<br>';
            todoItem.parentElement.after(p);
            todoItem.remove();
            const r = document.createRange();
            r.setStart(p, 0);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
          } else {
            const nextLi = document.createElement('li');
            nextLi.className = 'vault-todo-item';
            nextLi.innerHTML = '<input type="checkbox" contenteditable="false" /><span class="vault-todo-text"><br></span>';
            todoItem.after(nextLi);
            const span = nextLi.querySelector('.vault-todo-text');
            const r = document.createRange();
            r.setStart(span, 0);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
          }
          notifyChange();
          return;
        }
      }
    }

    // Markdown Space-triggered block shortcuts: #, ##, ###, ####, -, *, 1., >, []
    if (e.key === ' ') {
      const sel = window.getSelection();
      if (!sel || !sel.isCollapsed || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (range.startContainer.nodeType !== Node.TEXT_NODE) return;
      const parentEl = range.startContainer.parentElement;
      if (parentEl && parentEl.closest('pre, code')) return;

      const prefix = range.startContainer.nodeValue.slice(0, range.startOffset);
      const block = parentEl ? parentEl.closest('p, div, li') : null;
      if (!block || block === canvasEl) return;

      const clearTrigger = () => {
        const del = document.createRange();
        del.setStart(range.startContainer, 0);
        del.setEnd(range.startContainer, range.startOffset);
        del.deleteContents();
      };

      if (/^#{1,4}$/.test(prefix)) {
        e.preventDefault();
        clearTrigger();
        document.execCommand('formatBlock', false, `H${prefix.length}`);
        notifyChange();
      } else if (prefix === '-' || prefix === '*') {
        e.preventDefault();
        clearTrigger();
        document.execCommand('insertUnorderedList', false, null);
        notifyChange();
      } else if (prefix === '1.') {
        e.preventDefault();
        clearTrigger();
        document.execCommand('insertOrderedList', false, null);
        notifyChange();
      } else if (prefix === '>') {
        e.preventDefault();
        clearTrigger();
        document.execCommand('formatBlock', false, 'BLOCKQUOTE');
        notifyChange();
      } else if (prefix === '[]' || prefix === '[ ]') {
        e.preventDefault();
        clearTrigger();
        const ul = buildTodoList('');
        block.replaceWith(ul);
        const span = ul.querySelector('.vault-todo-text');
        const r = document.createRange();
        r.setStart(span, 0);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
        notifyChange();
      } else if (prefix === '---') {
        e.preventDefault();
        clearTrigger();
        const hr = document.createElement('hr');
        const p = document.createElement('p');
        p.innerHTML = '<br>';
        block.replaceWith(hr);
        hr.after(p);
        const r = document.createRange();
        r.setStart(p, 0);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
        notifyChange();
      }
    }
  });

  // Trigger "/" slash menu on input
  canvasEl.addEventListener('input', (e) => {
    if (!active) return;
    if (e.data === '/') {
      const sel = window.getSelection();
      if (sel && sel.isCollapsed && sel.rangeCount > 0) {
        const r = sel.getRangeAt(0);
        const node = r.startContainer;
        if (node.nodeType === Node.TEXT_NODE && !node.parentElement?.closest('pre, code')) {
          const before = node.nodeValue.slice(0, r.startOffset);
          if (before === '/' || /\s\/$/.test(before)) {
            showSlashMenu(r);
          }
        }
      }
    } else if (slashOpen) {
      hideSlashMenu();
    }
    notifyChange();
  });

  // Paste clipboard images directly as Base64
  canvasEl.addEventListener('paste', async (e) => {
    if (!active) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const it of Array.from(items)) {
      if (it.type && it.type.startsWith('image/')) {
        e.preventDefault();
        const file = it.getAsFile();
        if (!file) continue;
        try {
          const dataUrl = await fileToDataUrl(file);
          const img = document.createElement('img');
          img.src = dataUrl;
          img.alt = '粘贴图片';
          insertNodeAtSelection(img, true);
          showToast('已粘贴图片到文档 ✓');
        } catch (_) {}
        return;
      }
    }
  });

  // ==================== Interactive Clicks & Double-Click Editing Inside Canvas ====================
  canvasEl.addEventListener('click', (e) => {
    if (!active) return;

    // Todo checkbox toggle
    if (e.target.matches('.vault-todo-item input[type="checkbox"]')) {
      const li = e.target.closest('.vault-todo-item');
      if (li) li.classList.toggle('done', e.target.checked);
      notifyChange();
      return;
    }

    // Card hover buttons (edit Mermaid / delete diagram card)
    const cardBtn = e.target.closest('[data-card-act]');
    if (cardBtn) {
      e.preventDefault();
      e.stopPropagation();
      const act = cardBtn.dataset.cardAct;
      const card = cardBtn.closest('.vault-diagram-wrap');
      if (!card) return;
      if (act === 'delete-card') {
        card.remove();
        notifyChange();
      } else if (act === 'edit-mermaid') {
        const src = card.getAttribute('data-vault-mermaid') || '';
        modals.openMermaidModal({
          initialCode: src,
          onConfirm: (res) => {
            const nextCard = buildMermaidCard(res);
            card.replaceWith(nextCard);
            notifyChange();
          }
        });
      }
      return;
    }

    // Show floating table controls when clicking a cell
    const cell = e.target.closest('td, th');
    if (cell && canvasEl.contains(cell)) {
      showTableFloatBar(cell);
    } else {
      hideTableFloatBar();
    }

    saveSelection();
    syncToolbarState();
  });

  canvasEl.addEventListener('keyup', () => {
    saveSelection();
    syncToolbarState();
  });

  // Double-click any KaTeX math formula or Mermaid card to edit in place!
  canvasEl.addEventListener('dblclick', (e) => {
    if (!active) return;

    // 1. KaTeX math double-click
    const mathNode = e.target.closest('.katex-display, .katex');
    if (mathNode && canvasEl.contains(mathNode)) {
      e.preventDefault();
      e.stopPropagation();
      const targetNode = mathNode.closest('.katex-display') || mathNode;
      const isDisplay = targetNode.classList.contains('katex-display');
      const ann = targetNode.querySelector('annotation[encoding="application/x-tex"]');
      const tex =
        (ann && ann.textContent) ||
        targetNode.getAttribute('data-vault-tex') ||
        targetNode.querySelector('[data-vault-tex]')?.getAttribute('data-vault-tex') ||
        '';

      modals.openMathModal({
        initialTex: tex.trim(),
        displayMode: isDisplay,
        onConfirm: (res) => {
          const newEl = buildMathElement(res);
          targetNode.replaceWith(newEl);
          notifyChange();
          showToast('已更新 LaTeX 公式 ✓');
        }
      });
      return;
    }

    // 2. Mermaid card double-click
    const mermaidCard = e.target.closest('.vault-diagram-wrap[data-vault-mermaid]');
    if (mermaidCard && canvasEl.contains(mermaidCard)) {
      e.preventDefault();
      e.stopPropagation();
      const src = mermaidCard.getAttribute('data-vault-mermaid') || '';
      modals.openMermaidModal({
        initialCode: src,
        onConfirm: (res) => {
          const nextCard = buildMermaidCard(res);
          mermaidCard.replaceWith(nextCard);
          notifyChange();
          showToast('已更新 Mermaid 图表 ✓');
        }
      });
    }
  });

  // ==================== Floating Table Row / Col Controls ====================
  function showTableFloatBar(cell) {
    activeTableCell = cell;
    const tbl = cell.closest('table');
    if (!tbl) return;
    const rect = tbl.getBoundingClientRect();
    tableFloatBar.style.top = `${Math.max(54, rect.top - 36)}px`;
    tableFloatBar.style.left = `${Math.max(20, Math.min(window.innerWidth - 360, rect.left))}px`;
    tableFloatBar.style.display = 'flex';
  }

  function hideTableFloatBar() {
    activeTableCell = null;
    tableFloatBar.style.display = 'none';
  }

  tableFloatBar.querySelectorAll('button[data-tbl]').forEach((btn) => {
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    btn.addEventListener('click', () => {
      if (!activeTableCell) return;
      const tr = activeTableCell.closest('tr');
      const table = activeTableCell.closest('table');
      if (!tr || !table) return;
      const colIndex = Array.from(tr.children).indexOf(activeTableCell);
      const act = btn.dataset.tbl;

      if (act === 'addRowBelow') {
        const newTr = document.createElement('tr');
        const cols = tr.children.length;
        for (let i = 0; i < cols; i++) {
          const td = document.createElement('td');
          td.innerHTML = '<br>';
          newTr.appendChild(td);
        }
        if (tr.parentElement.tagName === 'THEAD') {
          let tbody = table.querySelector('tbody');
          if (!tbody) {
            tbody = document.createElement('tbody');
            table.appendChild(tbody);
          }
          tbody.prepend(newTr);
        } else {
          tr.after(newTr);
        }
      } else if (act === 'addColRight') {
        table.querySelectorAll('tr').forEach((row) => {
          const isHead = row.parentElement.tagName === 'THEAD';
          const newCell = document.createElement(isHead ? 'th' : 'td');
          newCell.innerHTML = isHead ? '新列' : '<br>';
          const ref = row.children[colIndex];
          if (ref) ref.after(newCell);
          else row.appendChild(newCell);
        });
      } else if (act === 'delRow') {
        if (table.querySelectorAll('tr').length <= 1) {
          (table.closest('.vault-table-wrap') || table).remove();
          hideTableFloatBar();
        } else {
          tr.remove();
          hideTableFloatBar();
        }
      } else if (act === 'delCol') {
        if (tr.children.length <= 1) {
          (table.closest('.vault-table-wrap') || table).remove();
          hideTableFloatBar();
        } else {
          table.querySelectorAll('tr').forEach((row) => {
            if (row.children[colIndex]) row.children[colIndex].remove();
          });
          hideTableFloatBar();
        }
      } else if (act === 'delTable') {
        (table.closest('.vault-table-wrap') || table).remove();
        hideTableFloatBar();
      }
      notifyChange();
    });
  });

  // Title editing events
  titleEl.addEventListener('keydown', (e) => {
    if (!active) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      canvasEl.focus();
    }
  });
  titleEl.addEventListener('input', () => {
    if (active) notifyChange();
  });

  // ==================== Public API ====================
  return {
    mount(htmlContent) {
      active = true;
      canvasEl.innerHTML = htmlContent && htmlContent.trim() ? htmlContent : '<p><br></p>';
      decorateAtomicBlocks(canvasEl);
      titleEl.setAttribute('contenteditable', 'true');
      canvasEl.style.display = 'block';
      toolbarEl.style.display = 'flex';
      hideSlashMenu();
      hideTableFloatBar();
    },

    unmount() {
      active = false;
      exitFormatPainter();
      titleEl.setAttribute('contenteditable', 'false');
      canvasEl.style.display = 'none';
      toolbarEl.style.display = 'none';
      hideSlashMenu();
      hideTableFloatBar();
      closeAllDropdowns();
    },

    isActive() {
      return active;
    },

    getSnapshot() {
      const cleaned = stripEditorArtifacts(canvasEl);
      const html = cleaned.innerHTML;
      const text = (cleaned.textContent || '').replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
      const title = (titleEl.textContent || '').replace(/\s+/g, ' ').trim() || '无标题文档';
      const features = {
        hasMath: Boolean(cleaned.querySelector('.katex, mjx-container')),
        hasSvg: Boolean(cleaned.querySelector('.vault-diagram-wrap, svg, iframe.vault-widget-frame')),
        hasCode: Boolean(cleaned.querySelector('.vault-code-block, pre')),
        hasImage: Boolean(cleaned.querySelector('img:not([data-vault-icon="1"])')),
        hasTable: Boolean(cleaned.querySelector('table')),
        hasThinking: Boolean(cleaned.querySelector('.vault-thinking'))
      };
      return { title, html, text, features };
    },

    triggerInsert
  };
}
