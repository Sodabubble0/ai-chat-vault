import { PLATFORMS, DEFAULT_FOLDER, getPlatformInfo, formatTime } from '../shared/constants.js';
import {
  vaultListFavorites,
  vaultGetItem,
  vaultSaveFavorite,
  vaultUpdateFavorite,
  vaultDeleteFavorite,
  vaultExportAllAsJson,
  vaultImportFromJson,
  vaultReadTree,
  vaultSaveTree,
  vaultCreateBlankNote,
  getStorageStatus,
  checkNativeBridgeHealth,
  pickNativeFolderDialog,
  openNativeStorageFolder,
  configureNativeStorage,
  selectCustomStorageFolder,
  unlockLocalFolder,
  switchToBrowserStorage,
  updateStorageOptions
} from '../shared/vault-store.js';
import { VAULT_RENDER_CSS } from '../shared/render-styles.js';
import {
  renderMessagesHtml,
  generateStandaloneHtml,
  generateMarkdown,
  triggerFileDownload
} from '../shared/html-exporter.js';
import { initEditorModals } from './modals.js';
import { createNotebookEditor } from './editor.js';

// Inject shared high-fidelity render CSS
const renderStyleEl = document.createElement('style');
renderStyleEl.textContent = VAULT_RENDER_CSS;
document.head.appendChild(renderStyleEl);

// ==================== Application State ====================
const state = {
  allItems: [],
  filteredItems: [],
  tree: { version: 1, folders: [] },
  selectedId: null,
  selectedFullItem: null,
  mode: 'read', // 'read' | 'edit' (defaults to Read Mode as requested)
  sidebarView: 'tree', // 'tree' | 'filter'
  isDirty: false,
  autoSaveTimer: null,
  storageStatus: null,
  filters: {
    platform: 'all',
    tag: '',
    starredOnly: false,
    feature: 'all',
    query: ''
  },
  theme:
    localStorage.getItem('ai_vault_theme') ||
    (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
};

// ==================== DOM References ====================
const els = {
  appShell: document.getElementById('appShell'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),
  collapseSidebarBtn: document.getElementById('collapseSidebarBtn'),
  expandSidebarBtn: document.getElementById('expandSidebarBtn'),
  totalDocsBadge: document.getElementById('totalDocsBadge'),
  searchInput: document.getElementById('searchInput'),
  sidebarAddBtn: document.getElementById('sidebarAddBtn'),
  sidebarAddMenu: document.getElementById('sidebarAddMenu'),
  newBlankNoteBtn: document.getElementById('newBlankNoteBtn'),
  newRootFolderBtn: document.getElementById('newRootFolderBtn'),
  tabTreeBtn: document.getElementById('tabTreeBtn'),
  tabFilterBtn: document.getElementById('tabFilterBtn'),
  treeViewPanel: document.getElementById('treeViewPanel'),
  filterViewPanel: document.getElementById('filterViewPanel'),
  expandAllFoldersBtn: document.getElementById('expandAllFoldersBtn'),
  collapseAllFoldersBtn: document.getElementById('collapseAllFoldersBtn'),
  dirTreeRoot: document.getElementById('dirTreeRoot'),
  countAll: document.getElementById('countAll'),
  countStarred: document.getElementById('countStarred'),
  countMath: document.getElementById('countMath'),
  countSvg: document.getElementById('countSvg'),
  countCode: document.getElementById('countCode'),
  countImage: document.getElementById('countImage'),
  platformNav: document.getElementById('platformNav'),
  tagCloud: document.getElementById('tagCloud'),
  filteredDocList: document.getElementById('filteredDocList'),
  wordCountStatus: document.getElementById('wordCountStatus'),
  backupExportBtn: document.getElementById('backupExportBtn'),
  backupImportBtn: document.getElementById('backupImportBtn'),
  backupFileInput: document.getElementById('backupFileInput'),
  storageCard: document.getElementById('storageCard'),
  storageLabel: document.getElementById('storageLabel'),
  openStorageModalBtn: document.getElementById('openStorageModalBtn'),
  openExplorerBtn: document.getElementById('openExplorerBtn'),
  authBanner: document.getElementById('authBanner'),
  authBannerFolder: document.getElementById('authBannerFolder'),
  unlockFolderBtn: document.getElementById('unlockFolderBtn'),
  readerEmpty: document.getElementById('readerEmpty'),
  emptyNewNoteBtn: document.getElementById('emptyNewNoteBtn'),
  loadSampleBtn: document.getElementById('loadSampleBtn'),
  docWorkspace: document.getElementById('docWorkspace'),
  docBreadcrumb: document.getElementById('docBreadcrumb'),
  saveStatusPill: document.getElementById('saveStatusPill'),
  readModeActions: document.getElementById('readModeActions'),
  editModeActions: document.getElementById('editModeActions'),
  starBtn: document.getElementById('starBtn'),
  toggleMetaBtn: document.getElementById('toggleMetaBtn'),
  exportHtmlBtn: document.getElementById('exportHtmlBtn'),
  exportMdBtn: document.getElementById('exportMdBtn'),
  printBtn: document.getElementById('printBtn'),
  sourceUrlLink: document.getElementById('sourceUrlLink'),
  deleteBtn: document.getElementById('deleteBtn'),
  enterEditBtn: document.getElementById('enterEditBtn'),
  restoreOriginalBtn: document.getElementById('restoreOriginalBtn'),
  cancelEditBtn: document.getElementById('cancelEditBtn'),
  finishEditBtn: document.getElementById('finishEditBtn'),
  toggleTocBtn: document.getElementById('toggleTocBtn'),
  editorToolbar: document.getElementById('editorToolbar'),
  metaEditor: document.getElementById('metaEditor'),
  editFolderSelect: document.getElementById('editFolderSelect'),
  editTagsInput: document.getElementById('editTagsInput'),
  editNoteInput: document.getElementById('editNoteInput'),
  cancelMetaBtn: document.getElementById('cancelMetaBtn'),
  saveMetaBtn: document.getElementById('saveMetaBtn'),
  docBodyArea: document.querySelector('.doc-body-area'),
  docScrollCanvas: document.getElementById('docScrollCanvas'),
  detailPlatformPill: document.getElementById('detailPlatformPill'),
  detailModePill: document.getElementById('detailModePill'),
  detailTime: document.getElementById('detailTime'),
  detailTitle: document.getElementById('detailTitle'),
  detailTagsRow: document.getElementById('detailTagsRow'),
  detailNoteBox: document.getElementById('detailNoteBox'),
  detailNoteText: document.getElementById('detailNoteText'),
  detailThread: document.getElementById('detailThread'),
  editorCanvas: document.getElementById('editorCanvas'),
  kbToc: document.getElementById('kbToc'),
  readerTocNav: document.getElementById('readerTocNav'),
  // Storage Modal
  storageModal: document.getElementById('storageModal'),
  closeStorageModalBtn: document.getElementById('closeStorageModalBtn'),
  modalStorageStatus: document.getElementById('modalStorageStatus'),
  bridgeStatusPill: document.getElementById('bridgeStatusPill'),
  nativeSetupGuide: document.getElementById('nativeSetupGuide'),
  extIdDisplay: document.getElementById('extIdDisplay'),
  copyExtIdBtn: document.getElementById('copyExtIdBtn'),
  recheckBridgeBtn: document.getElementById('recheckBridgeBtn'),
  nativePathConfig: document.getElementById('nativePathConfig'),
  nativePathInput: document.getElementById('nativePathInput'),
  nativeBrowseBtn: document.getElementById('nativeBrowseBtn'),
  saveNativePathBtn: document.getElementById('saveNativePathBtn'),
  modalOpenExplorerBtn: document.getElementById('modalOpenExplorerBtn'),
  saveHtmlCopyCheckbox: document.getElementById('saveHtmlCopyCheckbox'),
  pickFolderBtn: document.getElementById('pickFolderBtn'),
  switchBrowserBtn: document.getElementById('switchBrowserBtn'),
  toast: document.getElementById('vaultToast')
};

// ==================== Helpers ====================
let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
}

function escapeText(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function countWords(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  const cjk = (s.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latin = (s.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
  return cjk + latin;
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('ai_vault_theme', theme);
  els.themeToggleBtn.textContent = theme === 'dark' ? '☀' : '☾';
}

function setSaveStatus(text, kind = '') {
  els.saveStatusPill.textContent = text;
  els.saveStatusPill.className = `save-status-pill${kind ? ' ' + kind : ''}`;
}

function modeLabel(item) {
  if (item.docType === 'note') return '个人笔记';
  if (item.mode === 'answer') return '单条回答';
  if (item.mode === 'conversation') return '整篇对话';
  return '问答对';
}

function getFolderPathNames(folderId) {
  const names = [];
  let curId = folderId;
  let guard = 0;
  while (curId && guard < 10) {
    guard++;
    const f = (state.tree.folders || []).find((x) => x.id === curId);
    if (!f) break;
    names.unshift(f.name);
    curId = f.parentId || '';
  }
  return names;
}

// ==================== Initialize Modals & WYSIWYG Editor ====================
const modals = initEditorModals();

const editor = createNotebookEditor({
  canvasEl: els.editorCanvas,
  titleEl: els.detailTitle,
  toolbarEl: els.editorToolbar,
  modals,
  showToast,
  onContentChange: () => {
    state.isDirty = true;
    setSaveStatus('编辑中 · 尚未保存', 'saving');
    const snap = editor.getSnapshot();
    els.wordCountStatus.textContent = `${countWords(snap.text)} 字`;
    refreshLiveToc(els.editorCanvas);
    scheduleAutoSave();
  }
});

// ==================== Convert AI Capture to Editable Document HTML ====================
function buildInitialEditableHtml(item) {
  if (item.editedHtml && item.editedHtml.trim()) {
    return item.editedHtml;
  }
  const msgs = item.messages || [];
  if (!msgs.length) return '<p><br></p>';

  const blocks = [];
  for (const m of msgs) {
    if (m.role === 'user') {
      const qHtml = m.html || `<p>${escapeText(m.text || '')}</p>`;
      blocks.push(
        `<div class="vault-callout" data-callout="info"><span class="vault-callout-icon">💬</span><div class="vault-callout-body"><p><strong>原始提问</strong></p>${qHtml}</div></div>`
      );
    } else {
      if (m.thinkingHtml) {
        blocks.push(
          `<details class="vault-thinking"><summary>深度思考过程</summary><div class="vault-thinking-body">${m.thinkingHtml}</div></details>`
        );
      }
      blocks.push(m.html || `<p>${escapeText(m.text || '')}</p>`);
    }
  }
  return blocks.join('\n');
}

// ==================== Auto-Save & Manual Save ====================
function scheduleAutoSave() {
  clearTimeout(state.autoSaveTimer);
  state.autoSaveTimer = setTimeout(() => {
    if (state.mode === 'edit' && state.isDirty) {
      saveCurrentEdits({ silent: true });
    }
  }, 1800);
}

async function saveCurrentEdits({ silent = false } = {}) {
  if (state.mode !== 'edit' || !state.selectedFullItem) return false;
  clearTimeout(state.autoSaveTimer);
  const item = state.selectedFullItem;
  const snap = editor.getSnapshot();
  const words = countWords(snap.text);

  setSaveStatus('正在保存到本地...', 'saving');
  try {
    const patch = {
      title: snap.title,
      editedHtml: snap.html,
      editedText: snap.text,
      summary: snap.text.replace(/\s+/g, ' ').slice(0, 180) || item.summary,
      features: snap.features,
      wordCount: words
    };
    // Permanently snapshot original AI capture messages before first edit
    if (item.docType !== 'note' && !item.originalMessages && Array.isArray(item.messages) && item.messages.length > 0) {
      patch.originalMessages = item.messages;
    }

    const updated = await vaultUpdateFavorite(item.id, patch);
    state.selectedFullItem = updated;
    state.isDirty = false;

    // Update lightweight metadata in state.allItems immediately (no full reload flicker)
    const idx = state.allItems.findIndex((x) => x.id === updated.id);
    if (idx >= 0) {
      state.allItems[idx] = {
        ...state.allItems[idx],
        title: updated.title,
        summary: updated.summary,
        features: updated.features,
        wordCount: updated.wordCount,
        hasEdited: true,
        updatedAt: updated.updatedAt
      };
    }

    const targetLabel =
      state.storageStatus?.mode === 'native' ? `已保存至 ${state.storageStatus.folderName} ✓` : '已保存 ✓';
    setSaveStatus(targetLabel, 'saved');
    els.wordCountStatus.textContent = `${words} 字`;
    updateBreadcrumb(updated);
    renderDirectoryTree();
    if (!silent) showToast('文档已保存并同步离线 HTML ✓');
    return true;
  } catch (err) {
    setSaveStatus('保存失败', 'saving');
    showToast(`保存失败：${err.message || err}`);
    return false;
  }
}

// ==================== Mode Switching: Read Mode <-> Edit Mode ====================
async function enterEditMode() {
  const item = state.selectedFullItem;
  if (!item) return;
  els.metaEditor.style.display = 'none';
  state.mode = 'edit';
  state.isDirty = false;

  els.readModeActions.style.display = 'none';
  els.editModeActions.style.display = 'flex';
  els.detailThread.style.display = 'none';

  // Show "Restore Original AI" button for captured AI docs
  const hasOrigin =
    item.docType !== 'note' &&
    ((item.originalMessages && item.originalMessages.length > 0) ||
      (item.messages && item.messages.length > 0));
  els.restoreOriginalBtn.style.display = hasOrigin ? 'inline-flex' : 'none';

  const editableHtml = buildInitialEditableHtml(item);
  editor.mount(editableHtml);
  refreshLiveToc(els.editorCanvas);
  setSaveStatus('编辑模式（支持自动保存 · Ctrl+S）');
}

async function exitEditMode({ saveFirst = true } = {}) {
  clearTimeout(state.autoSaveTimer);
  if (saveFirst && state.isDirty) {
    await saveCurrentEdits({ silent: false });
  }
  state.mode = 'read';
  state.isDirty = false;
  editor.unmount();

  els.editModeActions.style.display = 'none';
  els.readModeActions.style.display = 'flex';
  els.detailThread.style.display = 'flex';

  await renderReaderContentOnly(state.selectedFullItem);
  setSaveStatus('阅读模式');
}

els.enterEditBtn.addEventListener('click', enterEditMode);
els.finishEditBtn.addEventListener('click', () => exitEditMode({ saveFirst: true }));
els.cancelEditBtn.addEventListener('click', async () => {
  if (state.isDirty && !confirm('有尚未保存的修改，确定放弃并退出编辑吗？')) return;
  await exitEditMode({ saveFirst: false });
});

els.restoreOriginalBtn.addEventListener('click', async () => {
  const item = state.selectedFullItem;
  if (!item) return;
  const origMsgs = item.originalMessages || item.messages;
  if (!origMsgs || !origMsgs.length) {
    showToast('没有可还原的原始 AI 快照');
    return;
  }
  if (!confirm('确定要还原为从 AI 网页抓取时的原始内容吗？（当前编辑稿将被替换）')) return;
  const restored = await vaultUpdateFavorite(item.id, {
    messages: origMsgs,
    editedHtml: '',
    editedText: ''
  });
  state.selectedFullItem = restored;
  state.isDirty = false;
  await exitEditMode({ saveFirst: false });
  await reloadAll(true);
  showToast('已还原为 AI 原始版本 ✓');
});

// ==================== Multi-Level Directory Tree Management ====================
function makeFolderId() {
  return `fld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

async function persistTree() {
  await vaultSaveTree(state.tree);
  renderDirectoryTree();
  populateFolderSelect();
}

async function createFolder(parentId = '') {
  const name = prompt(parentId ? '请输入子目录名称：' : '请输入新目录名称：', '新文件夹');
  if (!name || !name.trim()) return;
  state.tree.folders.push({
    id: makeFolderId(),
    name: name.trim(),
    parentId: parentId || '',
    expanded: true,
    order: state.tree.folders.length
  });
  // Ensure parent is expanded
  if (parentId) {
    const p = state.tree.folders.find((f) => f.id === parentId);
    if (p) p.expanded = true;
  }
  await persistTree();
  showToast(`已创建目录「${name.trim()}」`);
}

async function renameFolder(folderId) {
  const f = state.tree.folders.find((x) => x.id === folderId);
  if (!f) return;
  const nextName = prompt('重命名目录：', f.name);
  if (!nextName || !nextName.trim() || nextName.trim() === f.name) return;
  f.name = nextName.trim();
  await persistTree();
  if (state.selectedFullItem && state.selectedFullItem.folderId === folderId) {
    updateBreadcrumb(state.selectedFullItem);
  }
}

async function deleteFolder(folderId) {
  const f = state.tree.folders.find((x) => x.id === folderId);
  if (!f) return;
  if (!confirm(`确定删除目录「${f.name}」吗？（该目录下的文档不会丢失，会自动移至根目录）`)) return;

  // Collect this folder and descendant folder IDs
  const toRemove = new Set([folderId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const fld of state.tree.folders) {
      if (fld.parentId && toRemove.has(fld.parentId) && !toRemove.has(fld.id)) {
        toRemove.add(fld.id);
        changed = true;
      }
    }
  }

  // Move affected docs back to root
  for (const doc of state.allItems) {
    if (doc.folderId && toRemove.has(doc.folderId)) {
      await vaultUpdateFavorite(doc.id, { folderId: '', folder: DEFAULT_FOLDER });
    }
  }

  state.tree.folders = state.tree.folders.filter((x) => !toRemove.has(x.id));
  await persistTree();
  await reloadAll(true);
  showToast(`已删除目录「${f.name}」`);
}

async function createBlankNoteIn(folderId = '') {
  if (state.mode === 'edit' && state.isDirty) {
    await saveCurrentEdits({ silent: true });
  }
  const fld = state.tree.folders.find((f) => f.id === folderId);
  if (fld) fld.expanded = true;

  const created = await vaultCreateBlankNote({
    title: '无标题文档',
    folderId: folderId || '',
    folder: fld ? fld.name : DEFAULT_FOLDER
  });
  state.selectedId = created.id;
  await reloadAll(true);
  // Immediately open newly created blank note in Edit Mode for instant writing!
  await enterEditMode();
  els.detailTitle.focus();
  const range = document.createRange();
  range.selectNodeContents(els.detailTitle);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

async function moveDocPrompt(docId) {
  const doc = state.allItems.find((d) => d.id === docId);
  if (!doc) return;
  const options = [{ id: '', label: '0. 根目录（未归类）' }];
  const walk = (parentId, prefix) => {
    state.tree.folders
      .filter((f) => (f.parentId || '') === parentId)
      .forEach((f) => {
        options.push({ id: f.id, label: `${options.length}. ${prefix}${f.name}` });
        walk(f.id, `${prefix}  └ `);
      });
  };
  walk('', '');

  const choice = prompt(
    `移动「${doc.title}」到哪个目录？请输入序号：\n\n${options.map((o) => o.label).join('\n')}`,
    '0'
  );
  if (choice === null) return;
  const idx = parseInt(choice.trim(), 10);
  if (isNaN(idx) || idx < 0 || idx >= options.length) {
    showToast('无效的目录序号');
    return;
  }
  const target = options[idx];
  const fld = state.tree.folders.find((f) => f.id === target.id);
  await vaultUpdateFavorite(docId, {
    folderId: target.id,
    folder: fld ? fld.name : DEFAULT_FOLDER
  });
  if (fld) {
    fld.expanded = true;
    await vaultSaveTree(state.tree);
  }
  await reloadAll(true);
  showToast(`已移动到「${fld ? fld.name : '根目录'}」✓`);
}

function populateFolderSelect() {
  els.editFolderSelect.innerHTML = '';
  const rootOpt = document.createElement('option');
  rootOpt.value = '';
  rootOpt.textContent = '根目录（默认收藏）';
  els.editFolderSelect.appendChild(rootOpt);

  const walk = (parentId, depth) => {
    state.tree.folders
      .filter((f) => (f.parentId || '') === parentId)
      .forEach((f) => {
        const opt = document.createElement('option');
        opt.value = f.id;
        opt.textContent = `${'　'.repeat(depth)}📁 ${f.name}`;
        els.editFolderSelect.appendChild(opt);
        walk(f.id, depth + 1);
      });
  };
  walk('', 0);
}

function renderDocRow(doc, depth = 0) {
  const plat = getPlatformInfo(doc.platform);
  const row = document.createElement('div');
  row.className = `tree-row doc-row${doc.id === state.selectedId ? ' active' : ''}`;
  row.style.paddingLeft = `${10 + depth * 16}px`;

  const dotColor = doc.docType === 'note' ? '#6366f1' : plat.color;
  row.innerHTML = `
    <span class="tree-plat-dot" style="background:${dotColor}" title="${doc.docType === 'note' ? '个人笔记' : plat.name}"></span>
    <span class="tree-label"></span>
    ${doc.starred ? '<span style="color:#f59e0b;font-size:11px;">★</span>' : ''}
    <span class="tree-row-actions">
      <button type="button" class="tree-act-btn" data-doc-act="move" title="移动到目录">↪</button>
      <button type="button" class="tree-act-btn danger" data-doc-act="del" title="删除文档">×</button>
    </span>
  `;
  row.querySelector('.tree-label').textContent = doc.title || '无标题文档';
  row.title = doc.title || '';

  row.addEventListener('click', (e) => {
    const actBtn = e.target.closest('[data-doc-act]');
    if (actBtn) {
      e.stopPropagation();
      if (actBtn.dataset.docAct === 'move') moveDocPrompt(doc.id);
      if (actBtn.dataset.docAct === 'del') confirmDeleteDoc(doc.id, doc.title);
      return;
    }
    selectDocument(doc.id);
  });
  return row;
}

function renderDirectoryTree() {
  const q = (state.filters.query || '').trim().toLowerCase();
  const visibleDocs = q ? state.filteredItems : state.allItems;
  const folderIds = new Set(state.tree.folders.map((f) => f.id));

  els.dirTreeRoot.innerHTML = '';

  if (!visibleDocs.length && !state.tree.folders.length) {
    els.dirTreeRoot.innerHTML = '<div class="tree-empty-hint">暂无文档<br>去 ChatGPT 收藏，或点击上方「+」新建空白笔记</div>';
    return;
  }

  // Group docs by folderId (invalid/orphan folderIds fall back to root '')
  const docsByFolder = new Map();
  for (const doc of visibleDocs) {
    const fid = doc.folderId && folderIds.has(doc.folderId) ? doc.folderId : '';
    if (!docsByFolder.has(fid)) docsByFolder.set(fid, []);
    docsByFolder.get(fid).push(doc);
  }

  // Helper: check if folder or any descendant contains matching docs during search
  function folderHasVisibleDocs(fid) {
    if ((docsByFolder.get(fid) || []).length > 0) return true;
    const subs = state.tree.folders.filter((f) => (f.parentId || '') === fid);
    return subs.some((sf) => folderHasVisibleDocs(sf.id));
  }

  function renderBranch(parentId, depth) {
    const frag = document.createDocumentFragment();
    const subFolders = state.tree.folders.filter((f) => (f.parentId || '') === parentId);

    for (const fld of subFolders) {
      if (q && !folderHasVisibleDocs(fld.id) && !fld.name.toLowerCase().includes(q)) continue;

      const isExpanded = q ? true : fld.expanded !== false;
      const row = document.createElement('div');
      row.className = 'tree-row folder-row';
      row.style.paddingLeft = `${8 + depth * 16}px`;
      row.innerHTML = `
        <span class="tree-chevron${isExpanded ? ' expanded' : ''}">▸</span>
        <span class="tree-icon">${isExpanded ? '📂' : '📁'}</span>
        <span class="tree-label"></span>
        <span class="tree-row-actions">
          <button type="button" class="tree-act-btn" data-fld-act="new-doc" title="在此目录新建文档">📄</button>
          <button type="button" class="tree-act-btn" data-fld-act="new-sub" title="新建子目录">+</button>
          <button type="button" class="tree-act-btn" data-fld-act="rename" title="重命名">✎</button>
          <button type="button" class="tree-act-btn danger" data-fld-act="del" title="删除目录">×</button>
        </span>
      `;
      row.querySelector('.tree-label').textContent = fld.name;

      row.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-fld-act]');
        if (btn) {
          e.stopPropagation();
          const a = btn.dataset.fldAct;
          if (a === 'new-doc') await createBlankNoteIn(fld.id);
          if (a === 'new-sub') await createFolder(fld.id);
          if (a === 'rename') await renameFolder(fld.id);
          if (a === 'del') await deleteFolder(fld.id);
          return;
        }
        fld.expanded = !isExpanded;
        await persistTree();
      });

      frag.appendChild(row);

      if (isExpanded) {
        const childrenBox = document.createElement('div');
        childrenBox.className = 'tree-children';
        childrenBox.appendChild(renderBranch(fld.id, depth + 1));
        frag.appendChild(childrenBox);
      }
    }

    const docsHere = docsByFolder.get(parentId) || [];
    for (const doc of docsHere) {
      frag.appendChild(renderDocRow(doc, depth));
    }

    return frag;
  }

  els.dirTreeRoot.appendChild(renderBranch('', 0));
}

// ==================== Filter & Tag Sidebar View ====================
function renderFilterPanel() {
  const all = state.allItems;
  els.totalDocsBadge.textContent = `${all.length} 篇文档`;
  els.countAll.textContent = String(all.length);
  els.countStarred.textContent = String(all.filter((i) => i.starred).length);
  els.countMath.textContent = String(all.filter((i) => i.features?.hasMath).length);
  els.countSvg.textContent = String(all.filter((i) => i.features?.hasSvg).length);
  els.countCode.textContent = String(all.filter((i) => i.features?.hasCode).length);
  els.countImage.textContent = String(all.filter((i) => i.features?.hasImage).length);

  // Platforms + Personal Notes
  const platCounts = {};
  for (const it of all) {
    const k = it.docType === 'note' ? 'other' : it.platform;
    platCounts[k] = (platCounts[k] || 0) + 1;
  }
  els.platformNav.innerHTML = '';
  for (const pid of ['chatgpt', 'deepseek', 'claude', 'gemini', 'other']) {
    const p = PLATFORMS[pid];
    const label = pid === 'other' ? '个人笔记' : p.name;
    const btn = document.createElement('button');
    btn.className = `nav-item${state.filters.platform === pid ? ' active' : ''}`;
    btn.innerHTML = `
      <span class="nav-item-label">
        <span class="plat-dot" style="background:${pid === 'other' ? '#6366f1' : p.color}"></span>
        <span>${label}</span>
      </span>
      <span class="nav-count">${platCounts[pid] || 0}</span>
    `;
    btn.addEventListener('click', () => {
      resetFilters();
      state.filters.platform = pid;
      applyFiltersAndRender();
    });
    els.platformNav.appendChild(btn);
  }

  // Tags
  const tagCounts = {};
  for (const it of all) {
    for (const t of it.tags || []) {
      tagCounts[t] = (tagCounts[t] || 0) + 1;
    }
  }
  const tagEntries = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]);
  els.tagCloud.innerHTML = '';
  if (!tagEntries.length) {
    els.tagCloud.innerHTML = '<span class="muted-hint">暂无标签</span>';
  } else {
    tagEntries.forEach(([t, cnt]) => {
      const chip = document.createElement('button');
      chip.className = `tag-chip${state.filters.tag === t ? ' active' : ''}`;
      chip.textContent = `#${t} (${cnt})`;
      chip.addEventListener('click', () => {
        const same = state.filters.tag === t;
        resetFilters();
        if (!same) state.filters.tag = t;
        applyFiltersAndRender();
      });
      els.tagCloud.appendChild(chip);
    });
  }

  // Filtered list inside filter view
  els.filteredDocList.innerHTML = '';
  if (!state.filteredItems.length) {
    els.filteredDocList.innerHTML = '<div class="tree-empty-hint">无匹配文档</div>';
  } else {
    state.filteredItems.forEach((doc) => {
      els.filteredDocList.appendChild(renderDocRow(doc, 0));
    });
  }

  // Highlight quick & feature buttons
  document.querySelectorAll('#filterViewPanel .nav-item[data-filter-type]').forEach((btn) => {
    const type = btn.dataset.filterType;
    const val = btn.dataset.value;
    let isAct = false;
    if (type === 'quick' && val === 'all') {
      isAct = !state.filters.starredOnly && state.filters.platform === 'all' && state.filters.feature === 'all' && !state.filters.tag;
    } else if (type === 'quick' && val === 'starred') {
      isAct = state.filters.starredOnly;
    } else if (type === 'feature') {
      isAct = state.filters.feature === val;
    }
    btn.classList.toggle('active', isAct);
  });
}

function resetFilters() {
  state.filters.platform = 'all';
  state.filters.tag = '';
  state.filters.starredOnly = false;
  state.filters.feature = 'all';
}

// ==================== Live TOC Outline + Scroll Sync ====================
let tocHeadings = [];

function scrollHeadingIntoCanvas(headingEl) {
  const canvas = els.docScrollCanvas;
  if (!canvas || !headingEl) return;
  const hRect = headingEl.getBoundingClientRect();
  const cRect = canvas.getBoundingClientRect();
  const targetTop = canvas.scrollTop + (hRect.top - cRect.top) - 24;
  canvas.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
}

function isAccessibleBoilerplateHeading(el) {
  if (!el) return true;
  if (el.classList.contains('sr-only') || el.closest('.sr-only')) return true;
  const txt = (el.textContent || '').trim();
  if (!txt) return true;
  if (/^(你说：|你：|You said:|ChatGPT 说：|ChatGPT said:|ChatGPT$|DeepSeek 说：|Claude 说：)/i.test(txt)) {
    return true;
  }
  return false;
}

function refreshLiveToc(rootEl) {
  const headings = Array.from(rootEl.querySelectorAll('h1, h2, h3, h4')).filter(
    (h) => !isAccessibleBoilerplateHeading(h)
  );
  tocHeadings = headings;
  els.readerTocNav.innerHTML = '';

  if (!headings.length) {
    els.readerTocNav.innerHTML = '<div class="toc-empty">暂无标题层级</div>';
    return;
  }

  headings.forEach((h, idx) => {
    const id = `doc-h-${idx}`;
    h.id = id;
    const lvl = parseInt(h.tagName.slice(1), 10) || 1;
    const a = document.createElement('a');
    a.href = `#${id}`;
    a.className = `lvl-${Math.min(4, lvl)}`;
    a.textContent = h.textContent.trim();
    a.addEventListener('click', (e) => {
      e.preventDefault();
      scrollHeadingIntoCanvas(h);
    });
    els.readerTocNav.appendChild(a);
  });
}

// Guard against browser ever scrolling locked outer viewport containers
window.addEventListener('scroll', () => {
  if (window.scrollY !== 0 || window.scrollX !== 0) {
    window.scrollTo(0, 0);
  }
});

els.docScrollCanvas.addEventListener('scroll', () => {
  if (!tocHeadings.length) return;
  const scrollTop = els.docScrollCanvas.getBoundingClientRect().top + 90;
  let activeIdx = 0;
  for (let i = 0; i < tocHeadings.length; i++) {
    const r = tocHeadings[i].getBoundingClientRect();
    if (r.top <= scrollTop) activeIdx = i;
    else break;
  }
  const links = els.readerTocNav.querySelectorAll('a');
  links.forEach((a, i) => a.classList.toggle('active', i === activeIdx));
});

// ==================== Reader Rendering & Read-Mode Interactions ====================
function openLightbox(nodeClone) {
  const overlay = document.createElement('div');
  overlay.className = 'vault-lightbox';
  const inner = document.createElement('div');
  inner.className = 'vault-lightbox-inner';
  inner.appendChild(nodeClone);
  overlay.appendChild(inner);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.remove();
  });
  const onKey = (e) => {
    if (e.key === 'Escape') {
      overlay.remove();
      document.removeEventListener('keydown', onKey);
    }
  };
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
}

function wireReadModeInteractions(item) {
  // 1. Copy code buttons
  els.detailThread.querySelectorAll('.vault-copy-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const block = btn.closest('.vault-code-block');
      const code = block ? block.querySelector('pre code, pre') : null;
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code.innerText || code.textContent || '');
        const old = btn.textContent;
        btn.textContent = '已复制 ✓';
        setTimeout(() => { btn.textContent = old; }, 1400);
      } catch (_) {}
    });
  });

  // 2. Click KaTeX math to copy LaTeX source
  els.detailThread.querySelectorAll('.katex').forEach((el) => {
    el.title = '点击复制原始 LaTeX 源码（进入编辑模式双击可修改）';
    el.addEventListener('click', async (e) => {
      e.stopPropagation();
      const ann = el.querySelector('annotation[encoding="application/x-tex"]');
      const tex = (ann && ann.textContent) || el.getAttribute('data-vault-tex') || '';
      if (!tex) return;
      try {
        await navigator.clipboard.writeText(tex.trim());
        showToast('已复制 LaTeX 源码');
      } catch (_) {}
    });
  });

  // 3. Lightbox zoom for images and SVG diagrams
  els.detailThread.querySelectorAll('.vault-prose img:not([data-vault-icon="1"])').forEach((img) => {
    img.addEventListener('click', () => openLightbox(img.cloneNode(true)));
  });
  els.detailThread.querySelectorAll('.vault-diagram-wrap').forEach((wrap) => {
    wrap.addEventListener('click', () => {
      const svg = wrap.querySelector('svg');
      if (svg) openLightbox(svg.cloneNode(true));
    });
  });

  // 4. Interactive Todo Checkbox even in Read Mode!
  els.detailThread.querySelectorAll('.vault-todo-item input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener('change', async () => {
      const li = cb.closest('.vault-todo-item');
      if (li) li.classList.toggle('done', cb.checked);
      if (cb.checked) cb.setAttribute('checked', 'checked');
      else cb.removeAttribute('checked');
      const docBody = els.detailThread.querySelector('.vault-doc-body');
      if (docBody && item) {
        const updated = await vaultUpdateFavorite(item.id, { editedHtml: docBody.innerHTML });
        state.selectedFullItem = updated;
        showToast('已更新待办状态 ✓');
      }
    });
  });

  // 5. Auto-resize embedded static widget iframes
  els.detailThread.querySelectorAll('iframe.vault-widget-frame').forEach((ifr) => {
    const fit = () => {
      try {
        const doc = ifr.contentDocument;
        if (doc && doc.documentElement) {
          const h = Math.max(doc.documentElement.scrollHeight || 0, doc.body?.scrollHeight || 0);
          if (h > 60) ifr.style.height = `${h + 16}px`;
        }
      } catch (_) {}
    };
    ifr.addEventListener('load', fit);
    setTimeout(fit, 150);
  });

  refreshLiveToc(els.detailThread);
}

function updateBreadcrumb(item) {
  const pathNames = getFolderPathNames(item.folderId);
  const parts = ['个人知识库', ...pathNames, item.title || '无标题文档'];
  els.docBreadcrumb.textContent = parts.join(' / ');
  els.docBreadcrumb.title = parts.join(' / ');
}

async function renderReaderContentOnly(item) {
  if (!item) return;
  const plat = getPlatformInfo(item.platform);
  const isNote = item.docType === 'note';

  els.detailPlatformPill.textContent = isNote ? '个人笔记' : plat.name;
  els.detailPlatformPill.style.background = isNote ? '#6366f1' : plat.color;
  els.detailModePill.textContent = modeLabel(item);
  els.detailTime.textContent = `更新于 ${formatTime(item.updatedAt || item.createdAt)}`;

  els.starBtn.textContent = item.starred ? '★' : '☆';
  els.starBtn.classList.toggle('starred', Boolean(item.starred));

  if (item.sourceUrl && !isNote) {
    els.sourceUrlLink.href = item.sourceUrl;
    els.sourceUrlLink.style.display = 'inline-flex';
  } else {
    els.sourceUrlLink.style.display = 'none';
  }

  updateBreadcrumb(item);
  els.detailTitle.textContent = item.title || '无标题文档';

  // Folder + tags badges
  els.detailTagsRow.innerHTML = '';
  const pathNames = getFolderPathNames(item.folderId);
  const folderText = pathNames.length ? pathNames.join(' / ') : (item.folder || DEFAULT_FOLDER);
  const fldBadge = document.createElement('span');
  fldBadge.className = 'detail-folder-badge';
  fldBadge.textContent = `📁 ${folderText}`;
  els.detailTagsRow.appendChild(fldBadge);

  for (const t of item.tags || []) {
    const span = document.createElement('span');
    span.className = 'detail-tag-badge';
    span.textContent = `#${t}`;
    els.detailTagsRow.appendChild(span);
  }

  if (item.note) {
    els.detailNoteText.textContent = item.note;
    els.detailNoteBox.style.display = 'block';
  } else {
    els.detailNoteBox.style.display = 'none';
  }

  els.detailThread.innerHTML = renderMessagesHtml(item);
  const words = item.wordCount || countWords(els.detailThread.textContent || '');
  els.wordCountStatus.textContent = `${words} 字`;
  wireReadModeInteractions(item);
}

let renderSeq = 0;

async function loadSelectedDocument() {
  const mySeq = ++renderSeq;
  const meta = state.allItems.find((i) => i.id === state.selectedId) || null;
  els.metaEditor.style.display = 'none';

  if (!meta) {
    state.selectedFullItem = null;
    els.readerEmpty.style.display = 'flex';
    els.docWorkspace.style.display = 'none';
    els.wordCountStatus.textContent = '0 字';
    return;
  }

  els.readerEmpty.style.display = 'none';
  els.docWorkspace.style.display = 'flex';

  // Always start in Read Mode when switching documents (per user preference)
  if (state.mode === 'edit') {
    state.mode = 'read';
    state.isDirty = false;
    editor.unmount();
    els.editModeActions.style.display = 'none';
    els.readModeActions.style.display = 'flex';
    els.detailThread.style.display = 'flex';
  }

  let fullItem = meta;
  if (meta._metaOnly) {
    els.detailTitle.textContent = meta.title || '加载中...';
    els.detailThread.innerHTML = '<div style="padding:24px;color:var(--v-text-muted);">正在从本地磁盘读取文档...</div>';
    try {
      const loaded = await vaultGetItem(meta.id);
      if (mySeq !== renderSeq) return;
      if (loaded) fullItem = loaded;
    } catch (err) {
      if (mySeq !== renderSeq) return;
      els.detailThread.innerHTML = `<div style="padding:24px;color:#ef4444;">读取失败：${escapeText(err.message || err)}</div>`;
      return;
    }
  }

  state.selectedFullItem = fullItem;
  await renderReaderContentOnly(fullItem);
  setSaveStatus('阅读模式');
}

async function selectDocument(id) {
  if (id === state.selectedId && state.selectedFullItem) return;
  if (state.mode === 'edit' && state.isDirty) {
    await saveCurrentEdits({ silent: true });
  }
  state.selectedId = id;
  state.selectedFullItem = null;
  renderDirectoryTree();
  renderFilterPanel();
  await loadSelectedDocument();
}

async function confirmDeleteDoc(id, title) {
  if (!confirm(`确定要删除文档「${title || '未命名'}」吗？此操作不可撤销。`)) return;
  if (id === state.selectedId && state.mode === 'edit') {
    state.isDirty = false;
    editor.unmount();
    state.mode = 'read';
  }
  await vaultDeleteFavorite(id);
  showToast('已删除文档');
  await reloadAll(false);
}

// ==================== Storage Settings Modal ====================
async function renderStorageStatusUI(statusOverride = null) {
  const status = statusOverride || (await getStorageStatus());
  state.storageStatus = status;
  els.storageCard.classList.remove('mode-folder', 'mode-locked');
  els.openExplorerBtn.style.display = 'none';
  els.modalOpenExplorerBtn.style.display = 'none';

  if (status.mode === 'native') {
    if (status.permission === 'granted') {
      els.storageCard.classList.add('mode-folder');
      els.storageLabel.textContent = `💾 ${status.nativePath}`;
      els.storageLabel.title = status.nativePath;
      els.openStorageModalBtn.textContent = '更改目录';
      els.openExplorerBtn.style.display = 'inline-flex';
      els.modalOpenExplorerBtn.style.display = 'inline-flex';
      els.authBanner.style.display = 'none';
    } else {
      els.storageCard.classList.add('mode-locked');
      els.storageLabel.textContent = '⚠ 桥接未连接';
      els.openStorageModalBtn.textContent = '检查桥接';
      els.authBanner.style.display = 'none';
    }
    els.switchBrowserBtn.style.display = 'inline-flex';
  } else if (status.mode === 'folder') {
    if (status.permission === 'granted') {
      els.storageCard.classList.add('mode-folder');
      els.storageLabel.textContent = `📁 ${status.folderName}`;
      els.openStorageModalBtn.textContent = '升级永久直存';
      els.authBanner.style.display = 'none';
    } else {
      els.storageCard.classList.add('mode-locked');
      els.storageLabel.textContent = `🔒 待授权：${status.folderName}`;
      els.openStorageModalBtn.textContent = '授权 / 设置';
      els.authBannerFolder.textContent = status.folderName;
      els.authBanner.style.display = 'flex';
    }
    els.switchBrowserBtn.style.display = 'inline-flex';
  } else {
    els.storageLabel.textContent = '⚠ 浏览器默认（C 盘）';
    els.openStorageModalBtn.textContent = '设到 D/E 盘';
    els.authBanner.style.display = 'none';
    els.switchBrowserBtn.style.display = 'none';
  }

  els.saveHtmlCopyCheckbox.checked = status.saveHtmlCopy !== false;

  if (status.mode === 'native') {
    const okHtml =
      status.permission === 'granted'
        ? '<span style="color:#10a37f;font-weight:600;">永久直存生效中（重启免授权 · 0 C盘占用）</span>'
        : `<span style="color:#ef4444;font-weight:600;">桥接连接异常：${escapeText(status.nativeError || '请运行 安装本地存储桥接.bat')}</span>`;
    els.modalStorageStatus.innerHTML = `
      <div><strong>当前模式：</strong>永久本地直存（Native Bridge）</div>
      <div><strong>保存路径：</strong><code>${escapeText(status.nativePath)}</code></div>
      <div><strong>状态：</strong>${okHtml}</div>
    `;
  } else if (status.mode === 'folder') {
    els.modalStorageStatus.innerHTML = `
      <div><strong>当前模式：</strong>浏览器临时文件夹（推荐升级下方永久直存）</div>
      <div><strong>目标文件夹：</strong><code>${escapeText(status.folderName)}</code></div>
    `;
  } else {
    els.modalStorageStatus.innerHTML = `
      <div><strong>当前模式：</strong>浏览器默认 IndexedDB（位于 C 盘）</div>
      <div><strong>当前 C 盘条目数：</strong>${status.browserPendingCount} 条</div>
    `;
  }
}

async function refreshBridgePanel() {
  els.extIdDisplay.textContent = chrome.runtime.id || '';
  els.bridgeStatusPill.className = 'bridge-pill';
  els.bridgeStatusPill.textContent = '检测中...';

  const status = await getStorageStatus({ checkNative: true });
  await renderStorageStatusUI(status);

  if (status.nativeAvailable) {
    els.bridgeStatusPill.className = 'bridge-pill ok';
    els.bridgeStatusPill.textContent = '✓ 桥接已就绪';
    els.nativeSetupGuide.style.display = 'none';
    els.nativePathConfig.style.display = 'flex';
    if (!els.nativePathInput.value.trim()) {
      els.nativePathInput.value = status.nativePath || 'D:\\AI收藏';
    }
  } else {
    els.bridgeStatusPill.className = 'bridge-pill off';
    els.bridgeStatusPill.textContent = '未安装桥接';
    els.nativeSetupGuide.style.display = 'block';
    els.nativePathConfig.style.display = 'none';
  }
}

async function openStorageModal() {
  els.storageModal.style.display = 'flex';
  await refreshBridgePanel();
}

function closeStorageModal() {
  els.storageModal.style.display = 'none';
}

// ==================== Data Loading Pipeline ====================
async function applyFiltersAndRender() {
  const res = await vaultListFavorites({
    platform: state.filters.platform,
    tag: state.filters.tag,
    starredOnly: state.filters.starredOnly,
    feature: state.filters.feature,
    query: state.filters.query
  });
  state.filteredItems = res.items || [];
  renderDirectoryTree();
  renderFilterPanel();
}

async function reloadAll(keepSelectedId = true) {
  const [listRes, treeData] = await Promise.all([vaultListFavorites({}), vaultReadTree()]);
  state.allItems = listRes.items || [];
  state.tree = treeData || { version: 1, folders: [] };
  await renderStorageStatusUI(listRes.status);
  populateFolderSelect();

  const fRes = await vaultListFavorites({
    platform: state.filters.platform,
    tag: state.filters.tag,
    starredOnly: state.filters.starredOnly,
    feature: state.filters.feature,
    query: state.filters.query
  });
  state.filteredItems = fRes.items || [];

  if (!keepSelectedId || !state.allItems.some((i) => i.id === state.selectedId)) {
    state.selectedId = state.allItems.length ? state.allItems[0].id : null;
  }

  renderDirectoryTree();
  renderFilterPanel();
  await loadSelectedDocument();
}

// ==================== Event Bindings ====================
// Theme & Panel Toggles
els.themeToggleBtn.addEventListener('click', () => {
  applyTheme(state.theme === 'dark' ? 'light' : 'dark');
});

els.collapseSidebarBtn.addEventListener('click', () => {
  els.appShell.classList.add('sidebar-collapsed');
  els.expandSidebarBtn.style.display = 'inline-flex';
});

els.expandSidebarBtn.addEventListener('click', () => {
  els.appShell.classList.remove('sidebar-collapsed');
  els.expandSidebarBtn.style.display = 'none';
});

els.toggleTocBtn.addEventListener('click', () => {
  els.docBodyArea.classList.toggle('toc-hidden');
});

// Sidebar Add (+) Menu
els.sidebarAddBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  els.sidebarAddMenu.classList.toggle('open');
});
els.newBlankNoteBtn.addEventListener('click', () => {
  els.sidebarAddMenu.classList.remove('open');
  createBlankNoteIn('');
});
els.newRootFolderBtn.addEventListener('click', () => {
  els.sidebarAddMenu.classList.remove('open');
  createFolder('');
});
els.emptyNewNoteBtn.addEventListener('click', () => createBlankNoteIn(''));

// Sidebar View Switch (Tree vs Filter)
function switchSidebarView(view) {
  state.sidebarView = view;
  els.tabTreeBtn.classList.toggle('active', view === 'tree');
  els.tabFilterBtn.classList.toggle('active', view === 'filter');
  els.treeViewPanel.style.display = view === 'tree' ? 'block' : 'none';
  els.filterViewPanel.style.display = view === 'filter' ? 'block' : 'none';
}
els.tabTreeBtn.addEventListener('click', () => switchSidebarView('tree'));
els.tabFilterBtn.addEventListener('click', () => switchSidebarView('filter'));

els.expandAllFoldersBtn.addEventListener('click', async () => {
  state.tree.folders.forEach((f) => { f.expanded = true; });
  await persistTree();
});
els.collapseAllFoldersBtn.addEventListener('click', async () => {
  state.tree.folders.forEach((f) => { f.expanded = false; });
  await persistTree();
});

// Filter panel static buttons
document.querySelectorAll('#filterViewPanel .nav-item[data-filter-type="quick"]').forEach((btn) => {
  btn.addEventListener('click', () => {
    resetFilters();
    if (btn.dataset.value === 'starred') state.filters.starredOnly = true;
    applyFiltersAndRender();
  });
});
document.querySelectorAll('#filterViewPanel .nav-item[data-filter-type="feature"]').forEach((btn) => {
  btn.addEventListener('click', () => {
    resetFilters();
    state.filters.feature = btn.dataset.value;
    applyFiltersAndRender();
  });
});

// Search input
let searchTimer = null;
els.searchInput.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => {
    state.filters.query = els.searchInput.value;
    applyFiltersAndRender();
  }, 150);
});

// Global shortcuts: Ctrl+J search, Ctrl+S save in Edit Mode
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') {
    e.preventDefault();
    els.appShell.classList.remove('sidebar-collapsed');
    els.expandSidebarBtn.style.display = 'none';
    els.searchInput.focus();
    els.searchInput.select();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    if (state.mode === 'edit') {
      e.preventDefault();
      saveCurrentEdits({ silent: false });
    }
  }
});

// Document Topbar Actions
els.starBtn.addEventListener('click', async () => {
  const item = state.selectedFullItem;
  if (!item) return;
  const updated = await vaultUpdateFavorite(item.id, { starred: !item.starred });
  state.selectedFullItem = updated;
  await reloadAll(true);
});

els.toggleMetaBtn.addEventListener('click', () => {
  const item = state.selectedFullItem;
  if (!item) return;
  const open = els.metaEditor.style.display === 'none';
  if (open) {
    populateFolderSelect();
    els.editFolderSelect.value = item.folderId || '';
    els.editTagsInput.value = (item.tags || []).join(', ');
    els.editNoteInput.value = item.note || '';
    els.metaEditor.style.display = 'block';
  } else {
    els.metaEditor.style.display = 'none';
  }
});

els.cancelMetaBtn.addEventListener('click', () => {
  els.metaEditor.style.display = 'none';
});

els.saveMetaBtn.addEventListener('click', async () => {
  const item = state.selectedFullItem;
  if (!item) return;
  const folderId = els.editFolderSelect.value || '';
  const fld = state.tree.folders.find((f) => f.id === folderId);
  const tags = els.editTagsInput.value
    .split(/[,，\s]+/)
    .map((s) => s.replace(/^#/, '').trim())
    .filter(Boolean);
  const updated = await vaultUpdateFavorite(item.id, {
    folderId,
    folder: fld ? fld.name : DEFAULT_FOLDER,
    tags: [...new Set(tags)],
    note: els.editNoteInput.value.trim()
  });
  state.selectedFullItem = updated;
  els.metaEditor.style.display = 'none';
  showToast('已保存文档属性 ✓');
  await reloadAll(true);
});

els.exportHtmlBtn.addEventListener('click', async () => {
  const item = state.selectedFullItem;
  if (!item) return;
  els.exportHtmlBtn.disabled = true;
  const old = els.exportHtmlBtn.textContent;
  els.exportHtmlBtn.textContent = '打包中...';
  try {
    const html = await generateStandaloneHtml(item, { theme: state.theme });
    triggerFileDownload(html, `${item.title || 'ai-note'}.html`, 'text/html;charset=utf-8');
    showToast('已导出独立离线 HTML ✓');
  } catch (err) {
    showToast(`导出失败：${err.message}`);
  } finally {
    els.exportHtmlBtn.disabled = false;
    els.exportHtmlBtn.textContent = old;
  }
});

els.exportMdBtn.addEventListener('click', () => {
  const item = state.selectedFullItem;
  if (!item) return;
  const md = generateMarkdown(item);
  triggerFileDownload(md, `${item.title || 'ai-note'}.md`, 'text/markdown;charset=utf-8');
  showToast('已导出 Markdown ✓');
});

els.printBtn.addEventListener('click', () => window.print());
els.deleteBtn.addEventListener('click', () => {
  const item = state.selectedFullItem;
  if (item) confirmDeleteDoc(item.id, item.title);
});

// Storage Modal Bindings
els.openStorageModalBtn.addEventListener('click', openStorageModal);
els.closeStorageModalBtn.addEventListener('click', closeStorageModal);
els.storageModal.addEventListener('click', (e) => {
  if (e.target === els.storageModal) closeStorageModal();
});
els.copyExtIdBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(chrome.runtime.id || '');
    showToast('已复制插件 ID ✓');
  } catch (_) {}
});
els.recheckBridgeBtn.addEventListener('click', async () => {
  await refreshBridgePanel();
  const ping = await checkNativeBridgeHealth();
  showToast(ping.available ? '检测到本地桥接已就绪 ✓' : '暂未检测到桥接，请先运行 安装本地存储桥接.bat');
});
els.nativeBrowseBtn.addEventListener('click', async () => {
  els.nativeBrowseBtn.disabled = true;
  els.nativeBrowseBtn.textContent = '打开中...';
  try {
    const res = await pickNativeFolderDialog(els.nativePathInput.value.trim());
    if (res && res.ok && res.baseDir) els.nativePathInput.value = res.baseDir;
  } catch (err) {
    showToast(`打开选择框失败：${err.message}`);
  } finally {
    els.nativeBrowseBtn.disabled = false;
    els.nativeBrowseBtn.textContent = '浏览...';
  }
});
els.saveNativePathBtn.addEventListener('click', async () => {
  const targetPath = els.nativePathInput.value.trim();
  if (!targetPath) {
    showToast('请输入或选择保存路径');
    return;
  }
  els.saveNativePathBtn.disabled = true;
  const old = els.saveNativePathBtn.textContent;
  els.saveNativePathBtn.textContent = '配置中...';
  try {
    const res = await configureNativeStorage(targetPath, {
      migrateExisting: true,
      saveHtmlCopy: els.saveHtmlCopyCheckbox.checked
    });
    closeStorageModal();
    await reloadAll(false);
    const mig = res.migrated > 0 ? `，已迁移 ${res.migrated} 条数据并清空 C 盘` : '';
    showToast(`已永久设为「${res.config.nativePath}」${mig} ✓`);
  } catch (err) {
    showToast(`设置失败：${err.message || err}`);
  } finally {
    els.saveNativePathBtn.disabled = false;
    els.saveNativePathBtn.textContent = old;
  }
});
async function handleOpenExplorer() {
  try {
    const res = await openNativeStorageFolder('html');
    if (!res || !res.ok) throw new Error(res?.error || '打开失败');
  } catch (err) {
    showToast(`无法打开文件夹：${err.message}`);
  }
}
els.openExplorerBtn.addEventListener('click', handleOpenExplorer);
els.modalOpenExplorerBtn.addEventListener('click', handleOpenExplorer);

els.saveHtmlCopyCheckbox.addEventListener('change', async () => {
  await updateStorageOptions({ saveHtmlCopy: els.saveHtmlCopyCheckbox.checked });
  showToast(els.saveHtmlCopyCheckbox.checked ? '已开启自动保存离线 HTML' : '已关闭自动保存 HTML');
});
els.pickFolderBtn.addEventListener('click', async () => {
  try {
    const res = await selectCustomStorageFolder({ migrateExisting: true });
    closeStorageModal();
    await reloadAll(false);
    showToast(`已设置临时目录「${res.config.folderName}」✓`);
  } catch (err) {
    if (err && err.name !== 'AbortError') showToast(`设置失败：${err.message}`);
  }
});
els.unlockFolderBtn.addEventListener('click', async () => {
  try {
    const res = await unlockLocalFolder();
    await reloadAll(false);
    showToast(`已解锁「${res.folderName}」✓`);
  } catch (err) {
    showToast(`授权失败：${err.message}`);
  }
});
els.switchBrowserBtn.addEventListener('click', async () => {
  if (!confirm('确定切回浏览器默认存储吗？（本地文件夹中已有文件不会被删除）')) return;
  await switchToBrowserStorage();
  closeStorageModal();
  await reloadAll(false);
  showToast('已切换回浏览器默认存储');
});

// Backup & Import
els.backupExportBtn.addEventListener('click', async () => {
  const json = await vaultExportAllAsJson();
  const dateStr = new Date().toISOString().slice(0, 10);
  triggerFileDownload(json, `AI-KnowledgeBase-Backup-${dateStr}.json`, 'application/json;charset=utf-8');
  showToast('已导出全库 JSON 备份 ✓');
});
els.backupImportBtn.addEventListener('click', () => els.backupFileInput.click());
els.backupFileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const res = await vaultImportFromJson(await file.text());
    showToast(`导入成功：新增 ${res.imported} 条，更新 ${res.updated} 条`);
    await reloadAll(false);
  } catch (err) {
    showToast(`导入失败：${err.message}`);
  } finally {
    els.backupFileInput.value = '';
  }
});

// Sample Document Loader
els.loadSampleBtn.addEventListener('click', async () => {
  const katexHtml =
    typeof window.katex !== 'undefined'
      ? window.katex.renderToString(
          '\\operatorname{Attention}(Q,K,V)=\\operatorname{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V',
          { displayMode: true, throwOnError: false }
        )
      : '';
  const sampleHtml = `
    <h2>1. 核心研究思路</h2>
    <p>本篇演示文档展示了语雀风格的本地编辑能力：你可以点击右上角 <strong>「✎ 编辑」</strong> 按钮，随时对文字进行 <strong>加粗</strong>、<mark style="background-color:#fef08a;">荧光笔高亮</mark>，或双击下方的数学公式进行修改。</p>
    <div class="vault-callout" data-callout="tip"><span class="vault-callout-icon">💡</span><div class="vault-callout-body"><p><strong>快捷操作提示</strong>：在编辑模式下，行首输入 <code># </code> 变标题、输入 <code>/</code> 呼出快捷插入菜单、直接 <code>Ctrl+V</code> 粘贴截图！</p></div></div>
    <h2>2. 数学公式（双击可离线编辑）</h2>
    ${katexHtml}
    <h2>3. 待办实验清单（阅读模式也可直接勾选）</h2>
    <ul class="vault-todo-list">
      <li class="vault-todo-item done"><input type="checkbox" checked="checked" /><span class="vault-todo-text">配置 E 盘永久免授权本地直存目录</span></li>
      <li class="vault-todo-item"><input type="checkbox" /><span class="vault-todo-text">点击右上角「✎ 编辑」，试试点工具栏「◈ 图表」插入一张 Mermaid 流程图</span></li>
    </ul>
  `;
  const { record } = await vaultSaveFavorite({
    sourceKey: 'demo:yuque_sample',
    docType: 'note',
    platform: 'other',
    mode: 'note',
    title: '演示笔记：语雀式编辑、公式与 Mermaid 图表',
    editedHtml: sampleHtml,
    editedText: '核心研究思路 数学公式 待办实验清单',
    tags: ['示例', '使用指南'],
    features: { hasMath: true, hasSvg: false, hasCode: false, hasImage: false, hasTable: false, hasThinking: false }
  });
  state.selectedId = record.id;
  await reloadAll(true);
  showToast('已加载演示笔记，点击右上角「✎ 编辑」即可体验！');
});

// URL Hash Routing
function readHashParams() {
  const hash = location.hash.replace(/^#/, '');
  const params = new URLSearchParams(hash);
  return { id: params.get('id') || null, action: params.get('action') || null };
}

window.addEventListener('hashchange', async () => {
  const { id, action } = readHashParams();
  if (action === 'storage') await openStorageModal();
  if (id) {
    resetFilters();
    state.filters.query = '';
    els.searchInput.value = '';
    await selectDocument(id);
  }
});

// Boot
(async function init() {
  applyTheme(state.theme);
  const { id, action } = readHashParams();
  if (id) state.selectedId = id;
  await reloadAll(Boolean(id));
  if (action === 'storage') {
    await openStorageModal();
  }
})();
