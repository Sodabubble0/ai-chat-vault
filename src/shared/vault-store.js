import { DEFAULT_FOLDER } from './constants.js';
import {
  generateId,
  buildSearchIndex,
  getSettingValue,
  setSettingValue,
  saveFavorite as saveBrowserFavorite,
  updateFavorite as updateBrowserFavorite,
  deleteFavorite as deleteBrowserFavorite,
  getFavorite as getBrowserFavorite,
  getFavoriteBySourceKey as getBrowserFavoriteBySourceKey,
  getSavedKeysByPrefix as getBrowserSavedKeysByPrefix,
  listFavorites as listBrowserFavorites,
  clearAllBrowserFavorites,
  getBrowserFavoriteCount
} from './db.js';
import {
  getStorageConfig,
  saveStorageConfig,
  getStoredDirHandle,
  clearDirHandle,
  queryDirPermission,
  requestDirPermission,
  pickLocalDirectory,
  writeRecordToFolder,
  deleteRecordFromFolder,
  readRecordFromFolder,
  readAllRecordsFromFolder,
  getFolderSavedKeysByPrefix,
  findFolderRecordBySourceKey,
  readTreeFromFolder,
  writeTreeToFolder
} from './local-fs.js';
import {
  pingNativeHost,
  nativeValidateDir,
  nativePickFolder,
  nativeOpenFolder,
  nativeSaveItem,
  nativeListItems,
  nativeGetFullItem,
  nativeDeleteItem,
  nativeGetSavedKeys,
  nativeFindBySourceKey,
  nativeReadTree,
  nativeSaveTree
} from './native-bridge.js';
import { generateStandaloneHtml } from './html-exporter.js';

const SAVED_KEYS_CACHE_KEY = 'ai_vault_saved_keys_cache_v1';

async function readSavedKeysCache() {
  try {
    if (!chrome?.storage?.local) return null;
    const data = await chrome.storage.local.get(SAVED_KEYS_CACHE_KEY);
    const cache = data && data[SAVED_KEYS_CACHE_KEY];
    if (cache && cache.initialized && cache.keys && typeof cache.keys === 'object') {
      return cache;
    }
  } catch (_) {}
  return null;
}

async function writeSavedKeysCache(keysMap, storageScope = '') {
  try {
    if (!chrome?.storage?.local) return;
    await chrome.storage.local.set({
      [SAVED_KEYS_CACHE_KEY]: {
        initialized: true,
        scope: storageScope,
        updatedAt: Date.now(),
        keys: keysMap || {}
      }
    });
  } catch (_) {}
}

async function invalidateSavedKeysCache() {
  try {
    if (!chrome?.storage?.local) return;
    await chrome.storage.local.remove(SAVED_KEYS_CACHE_KEY);
  } catch (_) {}
}

async function upsertSavedKeysCache(sourceKey, id) {
  if (!sourceKey || !id) return;
  try {
    const cache = await readSavedKeysCache();
    if (!cache) return;
    cache.keys[sourceKey] = id;
    cache.updatedAt = Date.now();
    await chrome.storage.local.set({ [SAVED_KEYS_CACHE_KEY]: cache });
  } catch (_) {}
}

async function removeSavedKeysCacheById(id) {
  if (!id) return;
  try {
    const cache = await readSavedKeysCache();
    if (!cache) return;
    let changed = false;
    for (const [k, v] of Object.entries(cache.keys)) {
      if (v === id) {
        delete cache.keys[k];
        changed = true;
      }
    }
    if (changed) {
      cache.updatedAt = Date.now();
      await chrome.storage.local.set({ [SAVED_KEYS_CACHE_KEY]: cache });
    }
  } catch (_) {}
}

function filterKeysByPrefix(keysMap, prefix = '') {
  if (!prefix) return { ...(keysMap || {}) };
  const out = {};
  for (const [k, v] of Object.entries(keysMap || {})) {
    if (k.startsWith(prefix)) out[k] = v;
  }
  return out;
}

function getStorageScope(status) {
  if (!status) return 'browser';
  if (status.mode === 'native') return `native:${status.nativePath || ''}`;
  if (status.mode === 'folder') return `folder:${status.folderName || ''}`;
  return 'browser';
}

function pathBasename(p) {
  const cleaned = String(p || '').replace(/[\\/]+$/, '');
  const parts = cleaned.split(/[\\/]/);
  return parts[parts.length - 1] || cleaned || '本地文件夹';
}

function countWords(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  const cjk = (s.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latin = (s.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
  return cjk + latin;
}

function normalizeRecord(payload, existing = null) {
  const now = Date.now();
  const messages = Array.isArray(payload.messages) ? payload.messages : (existing ? existing.messages : []);
  const editedHtml = payload.editedHtml !== undefined ? payload.editedHtml : (existing ? existing.editedHtml || '' : '');
  const editedText = payload.editedText !== undefined ? payload.editedText : (existing ? existing.editedText || '' : '');
  const originalMessages = payload.originalMessages !== undefined
    ? payload.originalMessages
    : (existing && existing.originalMessages ? existing.originalMessages : null);

  const plainForCount = editedText || messages.map((m) => m.text || '').join('\n');
  const computedWords = payload.wordCount !== undefined ? payload.wordCount : countWords(plainForCount);

  const record = {
    id: existing ? existing.id : (payload.id || generateId()),
    sourceKey: payload.sourceKey !== undefined ? payload.sourceKey : (existing ? existing.sourceKey : ''),
    docType: payload.docType || (existing ? existing.docType : 'ai_capture'),
    platform: payload.platform || (existing ? existing.platform : 'chatgpt'),
    mode: payload.mode || (existing ? existing.mode : 'qa'),
    title: (payload.title !== undefined ? payload.title : (existing ? existing.title : '未命名文档')).trim() || '未命名文档',
    conversationTitle: payload.conversationTitle !== undefined ? payload.conversationTitle : (existing ? existing.conversationTitle : ''),
    sourceUrl: payload.sourceUrl !== undefined ? payload.sourceUrl : (existing ? existing.sourceUrl : ''),
    sourceTheme: payload.sourceTheme || (existing ? existing.sourceTheme : 'light'),
    messages,
    originalMessages,
    editedHtml,
    editedText,
    summary: payload.summary !== undefined ? payload.summary : (existing ? existing.summary : ''),
    features: payload.features || (existing ? existing.features : {
      hasMath: false,
      hasSvg: false,
      hasCode: false,
      hasImage: false,
      hasTable: false,
      hasThinking: false
    }),
    tags: Array.isArray(payload.tags) ? payload.tags : (existing ? existing.tags : []),
    folder: payload.folder || (existing ? existing.folder : DEFAULT_FOLDER),
    folderId: payload.folderId !== undefined ? payload.folderId : (existing ? (existing.folderId || '') : ''),
    note: payload.note !== undefined ? payload.note : (existing ? existing.note : ''),
    starred: payload.starred !== undefined ? payload.starred : (existing ? existing.starred : false),
    wordCount: computedWords,
    htmlFilename: payload.htmlFilename || (existing ? existing.htmlFilename : ''),
    createdAt: existing ? existing.createdAt : (payload.createdAt || now),
    updatedAt: now
  };
  record.searchIndex = [buildSearchIndex(record), editedText.toLowerCase()].filter(Boolean).join('\n');
  return record;
}

function filterAndSortItems(all, {
  platform = 'all',
  folder = 'all',
  tag = '',
  starredOnly = false,
  feature = 'all',
  query = '',
  sortBy = 'updatedAt',
  limit = 0
} = {}) {
  const q = (query || '').trim().toLowerCase();
  const terms = q ? q.split(/\s+/).filter(Boolean) : [];

  let filtered = all.filter((item) => {
    if (platform !== 'all' && item.platform !== platform) return false;
    if (folder !== 'all' && (item.folder || DEFAULT_FOLDER) !== folder) return false;
    if (starredOnly && !item.starred) return false;
    if (tag && !(item.tags || []).includes(tag)) return false;
    if (feature !== 'all' && (!item.features || !item.features[feature])) return false;
    if (terms.length > 0) {
      const haystack = item.searchIndex || buildSearchIndex(item);
      for (const term of terms) {
        if (!haystack.includes(term)) return false;
      }
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortBy === 'createdAt') return (b.createdAt || 0) - (a.createdAt || 0);
    if (sortBy === 'title') return (a.title || '').localeCompare(b.title || '', 'zh-CN');
    return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
  });

  if (limit > 0) filtered = filtered.slice(0, limit);
  return filtered;
}

/**
 * Inspect current storage mode, native bridge health, folder permission state, and C-drive count.
 */
export async function getStorageStatus({ checkNative = false } = {}) {
  const config = await getStorageConfig();
  const browserCount = await getBrowserFavoriteCount();

  if (config.mode === 'native' && config.nativePath) {
    let nativeAvailable = true;
    let nativeError = '';
    if (checkNative) {
      const ping = await pingNativeHost();
      nativeAvailable = ping.available;
      nativeError = ping.error || '';
    }
    return {
      mode: 'native',
      nativePath: config.nativePath,
      folderName: pathBasename(config.nativePath),
      saveHtmlCopy: config.saveHtmlCopy !== false,
      permission: nativeAvailable ? 'granted' : 'disconnected',
      nativeAvailable,
      nativeError,
      hasHandle: false,
      browserPendingCount: browserCount
    };
  }

  if (config.mode === 'folder') {
    const handle = await getStoredDirHandle();
    if (handle) {
      const perm = await queryDirPermission(handle);
      return {
        mode: 'folder',
        nativePath: '',
        folderName: handle.name || config.folderName || '已选本地文件夹',
        saveHtmlCopy: config.saveHtmlCopy !== false,
        permission: perm,
        nativeAvailable: false,
        nativeError: '',
        hasHandle: true,
        browserPendingCount: browserCount
      };
    }
  }

  let nativeAvailable = false;
  if (checkNative) {
    const ping = await pingNativeHost();
    nativeAvailable = ping.available;
  }

  return {
    mode: 'browser',
    nativePath: config.nativePath || '',
    folderName: '',
    saveHtmlCopy: config.saveHtmlCopy !== false,
    permission: 'none',
    nativeAvailable,
    nativeError: '',
    hasHandle: false,
    browserPendingCount: browserCount
  };
}

export async function checkNativeBridgeHealth() {
  return await pingNativeHost();
}

export async function pickNativeFolderDialog(initialDir = '') {
  return await nativePickFolder(initialDir);
}

export async function openNativeStorageFolder(subDir = '') {
  const cfg = await getStorageConfig();
  if (!cfg.nativePath) throw new Error('尚未配置本地直存目录');
  return await nativeOpenFolder(cfg.nativePath, subDir);
}

/**
 * Configure permanent Native Messaging storage path (e.g. D:\AI收藏).
 * Validates writability, saves config, and migrates + clears any existing C-drive IndexedDB items.
 */
export async function configureNativeStorage(baseDir, { migrateExisting = true, saveHtmlCopy = true } = {}) {
  const check = await nativeValidateDir(baseDir);
  if (!check || !check.ok) {
    throw new Error((check && check.error) || '目录不可写');
  }
  const absDir = check.baseDir;
  await clearDirHandle();
  const config = await saveStorageConfig({
    mode: 'native',
    nativePath: absDir,
    folderName: pathBasename(absDir),
    saveHtmlCopy
  });

  let migrated = 0;
  if (migrateExisting) {
    const pendingItems = await listBrowserFavorites({});
    for (const item of pendingItems) {
      const record = normalizeRecord(item, null);
      const htmlContent = saveHtmlCopy
        ? await generateStandaloneHtml(record, { theme: record.sourceTheme || 'light' })
        : '';
      const res = await nativeSaveItem(absDir, record, htmlContent, saveHtmlCopy);
      if (res && res.ok) migrated++;
    }
    if (pendingItems.length > 0) {
      await clearAllBrowserFavorites();
    }
  }

  await invalidateSavedKeysCache();
  return { config, migrated, existingCount: check.existingCount || 0 };
}

/**
 * Flush any items temporarily cached in IndexedDB into FileSystemDirectoryHandle folder,
 * and clear C-drive IndexedDB favorites afterwards.
 */
export async function flushBrowserItemsToFolder(handle = null, clearAfter = true) {
  const dirHandle = handle || (await getStoredDirHandle());
  if (!dirHandle) return { migrated: 0 };
  const perm = await queryDirPermission(dirHandle);
  if (perm !== 'granted') return { migrated: 0, needsPermission: true };

  const cfg = await getStorageConfig();
  const pendingItems = await listBrowserFavorites({});
  if (!pendingItems.length) return { migrated: 0 };

  let migrated = 0;
  for (const item of pendingItems) {
    const existing = item.sourceKey ? await findFolderRecordBySourceKey(dirHandle, item.sourceKey) : null;
    const record = normalizeRecord(item, existing);
    await writeRecordToFolder(dirHandle, record, {
      saveHtmlCopy: cfg.saveHtmlCopy !== false,
      oldHtmlFilename: existing ? existing.htmlFilename : ''
    });
    migrated++;
  }

  if (clearAfter) {
    await clearAllBrowserFavorites();
  }
  return { migrated };
}

export async function selectCustomStorageFolder({ migrateExisting = true } = {}) {
  const { handle, config } = await pickLocalDirectory();
  let migrated = 0;
  if (migrateExisting) {
    const res = await flushBrowserItemsToFolder(handle, true);
    migrated = res.migrated || 0;
  }
  await invalidateSavedKeysCache();
  return { handle, config, migrated };
}

export async function unlockLocalFolder() {
  const handle = await getStoredDirHandle();
  if (!handle) throw new Error('尚未设置本地文件夹');
  const perm = await requestDirPermission(handle);
  if (perm !== 'granted') {
    throw new Error('未获得文件夹读写权限');
  }
  const flushRes = await flushBrowserItemsToFolder(handle, true);
  return { granted: true, folderName: handle.name, migrated: flushRes.migrated || 0 };
}

export async function switchToBrowserStorage() {
  await clearDirHandle();
  await saveStorageConfig({ mode: 'browser', folderName: '', nativePath: '' });
  await invalidateSavedKeysCache();
  return true;
}

export async function updateStorageOptions(patch) {
  return await saveStorageConfig(patch);
}

/**
 * Unified Save:
 * - Native Mode: writes directly to user's D/E drive via Native Messaging Host (permanent auth, 0 C-drive usage!)
 * - Folder Mode: writes via File System Access handle (stages if browser restarted before unlock)
 * - Browser Mode: writes to IndexedDB
 */
export async function vaultSaveFavorite(payload) {
  const status = await getStorageStatus();

  if (status.mode === 'native' && status.nativePath) {
    let existing = null;
    if (payload.sourceKey) {
      const found = await nativeFindBySourceKey(status.nativePath, payload.sourceKey);
      if (found && found.ok && found.meta && found.meta.id) {
        existing = await nativeGetFullItem(status.nativePath, found.meta.id);
      }
    } else if (payload.id) {
      existing = await nativeGetFullItem(status.nativePath, payload.id);
    }

    const record = normalizeRecord(payload, existing);
    const htmlContent = status.saveHtmlCopy
      ? await generateStandaloneHtml(record, { theme: record.sourceTheme || 'light' })
      : '';
    const res = await nativeSaveItem(status.nativePath, record, htmlContent, status.saveHtmlCopy);
    if (!res || !res.ok) {
      throw new Error((res && res.error) || '本地桥接写入失败');
    }
    const finalRec = { ...record, ...(res.meta || {}) };
    await upsertSavedKeysCache(finalRec.sourceKey, finalRec.id);
    return {
      record: finalRec,
      isUpdate: Boolean(res.isUpdate),
      storageMode: 'native',
      folderName: status.nativePath,
      stagedNeedsAuth: false
    };
  }

  if (status.mode === 'folder') {
    const handle = await getStoredDirHandle();
    if (handle && status.permission === 'granted') {
      const existing = payload.sourceKey
        ? await findFolderRecordBySourceKey(handle, payload.sourceKey)
        : (payload.id ? await readRecordFromFolder(handle, payload.id) : null);
      const record = normalizeRecord(payload, existing);
      const saved = await writeRecordToFolder(handle, record, {
        saveHtmlCopy: status.saveHtmlCopy,
        oldHtmlFilename: existing ? existing.htmlFilename : ''
      });
      await upsertSavedKeysCache(saved.sourceKey, saved.id);
      return {
        record: saved,
        isUpdate: Boolean(existing),
        storageMode: 'folder',
        folderName: status.folderName,
        stagedNeedsAuth: false
      };
    }

    const staged = await saveBrowserFavorite(payload);
    await upsertSavedKeysCache(staged.record.sourceKey, staged.record.id);
    return {
      record: staged.record,
      isUpdate: staged.isUpdate,
      storageMode: 'staged',
      folderName: status.folderName,
      stagedNeedsAuth: true
    };
  }

  const res = await saveBrowserFavorite(payload);
  await upsertSavedKeysCache(res.record.sourceKey, res.record.id);
  return {
    record: res.record,
    isUpdate: res.isUpdate,
    storageMode: 'browser',
    folderName: '',
    stagedNeedsAuth: false
  };
}

/**
 * Load a single full item (including messages/HTML/Base64 images) on demand.
 */
export async function vaultGetItem(id) {
  if (!id) return null;
  const status = await getStorageStatus();
  if (status.mode === 'native' && status.nativePath) {
    return await nativeGetFullItem(status.nativePath, id);
  }
  if (status.mode === 'folder' && status.permission === 'granted') {
    const handle = await getStoredDirHandle();
    const rec = await readRecordFromFolder(handle, id);
    if (rec) return rec;
  }
  return await getBrowserFavorite(id);
}

export async function vaultUpdateFavorite(id, patch) {
  const status = await getStorageStatus();

  if (status.mode === 'native' && status.nativePath) {
    const existing = await nativeGetFullItem(status.nativePath, id);
    if (!existing) throw new Error('未找到该收藏条目');
    const updated = normalizeRecord({ ...existing, ...patch, id: existing.id }, existing);
    const htmlContent = status.saveHtmlCopy
      ? await generateStandaloneHtml(updated, { theme: updated.sourceTheme || 'light' })
      : '';
    const res = await nativeSaveItem(status.nativePath, updated, htmlContent, status.saveHtmlCopy);
    if (!res || !res.ok) {
      throw new Error((res && res.error) || '本地桥接更新失败');
    }
    return updated;
  }

  if (status.mode === 'folder' && status.permission === 'granted') {
    const handle = await getStoredDirHandle();
    const existing = await readRecordFromFolder(handle, id);
    if (existing) {
      const updated = normalizeRecord({ ...existing, ...patch, id: existing.id }, existing);
      return await writeRecordToFolder(handle, updated, {
        saveHtmlCopy: status.saveHtmlCopy,
        oldHtmlFilename: existing.htmlFilename || ''
      });
    }
  }
  return await updateBrowserFavorite(id, patch);
}

export async function vaultDeleteFavorite(id) {
  const status = await getStorageStatus();
  if (status.mode === 'native' && status.nativePath) {
    const res = await nativeDeleteItem(status.nativePath, id);
    if (!res || !res.ok) throw new Error((res && res.error) || '删除失败');
  } else if (status.mode === 'folder' && status.permission === 'granted') {
    const handle = await getStoredDirHandle();
    await deleteRecordFromFolder(handle, id);
  }
  try {
    await deleteBrowserFavorite(id);
  } catch (_) {}
  await removeSavedKeysCacheById(id);
  return true;
}

export async function vaultListFavorites(filters = {}) {
  const status = await getStorageStatus();

  if (status.mode === 'native' && status.nativePath) {
    try {
      const res = await nativeListItems(status.nativePath, filters);
      if (res && res.ok) {
        const items = res.items || [];
        // Self-heal the saved-keys cache whenever an unfiltered list is loaded
        if (!filters || Object.keys(filters).length === 0) {
          const map = {};
          for (const it of items) {
            if (it && it.sourceKey && it.id) map[it.sourceKey] = it.id;
          }
          await writeSavedKeysCache(map, getStorageScope(status));
        }
        return {
          items,
          needsPermission: false,
          nativeDisconnected: false,
          status: { ...status, nativeAvailable: true, permission: 'granted' }
        };
      }
      throw new Error((res && res.error) || '本地桥接响应异常');
    } catch (err) {
      return {
        items: [],
        needsPermission: false,
        nativeDisconnected: true,
        error: err.message || String(err),
        status: { ...status, nativeAvailable: false, permission: 'disconnected', nativeError: err.message }
      };
    }
  }

  if (status.mode === 'folder') {
    if (status.permission === 'granted') {
      const handle = await getStoredDirHandle();
      if (status.browserPendingCount > 0) {
        await flushBrowserItemsToFolder(handle, true);
      }
      const all = await readAllRecordsFromFolder(handle);
      return {
        items: filterAndSortItems(all, filters),
        needsPermission: false,
        nativeDisconnected: false,
        status
      };
    }
    const staged = await listBrowserFavorites(filters);
    return {
      items: staged,
      needsPermission: true,
      nativeDisconnected: false,
      status
    };
  }

  const items = await listBrowserFavorites(filters);
  return {
    items,
    needsPermission: false,
    nativeDisconnected: false,
    status
  };
}

export async function vaultGetSavedKeysByPrefix(prefix = '') {
  const status = await getStorageStatus();
  const scope = getStorageScope(status);

  // Fast path: serve from chrome.storage.local cache without spawning Python on every page visit!
  const cached = await readSavedKeysCache();
  if (cached && cached.scope === scope) {
    return filterKeysByPrefix(cached.keys, prefix);
  }

  // Cold cache: hydrate once from active storage backend, then cache
  if (status.mode === 'native' && status.nativePath) {
    try {
      const res = await nativeGetSavedKeys(status.nativePath, '');
      if (res && res.ok) {
        const allKeys = res.keys || {};
        await writeSavedKeysCache(allKeys, scope);
        return filterKeysByPrefix(allKeys, prefix);
      }
    } catch (_) {}
    return {};
  }
  const merged = await getBrowserSavedKeysByPrefix('');
  if (status.mode === 'folder' && status.permission === 'granted') {
    const handle = await getStoredDirHandle();
    const folderKeys = await getFolderSavedKeysByPrefix(handle, '');
    const allKeys = { ...merged, ...folderKeys };
    await writeSavedKeysCache(allKeys, scope);
    return filterKeysByPrefix(allKeys, prefix);
  }
  await writeSavedKeysCache(merged, scope);
  return filterKeysByPrefix(merged, prefix);
}

export async function vaultGetFavoriteBySourceKey(sourceKey) {
  const status = await getStorageStatus();
  if (status.mode === 'native' && status.nativePath) {
    try {
      const res = await nativeFindBySourceKey(status.nativePath, sourceKey);
      if (res && res.ok && res.meta && res.meta.id) {
        return await nativeGetFullItem(status.nativePath, res.meta.id);
      }
    } catch (_) {}
    return null;
  }
  if (status.mode === 'folder' && status.permission === 'granted') {
    const handle = await getStoredDirHandle();
    const found = await findFolderRecordBySourceKey(handle, sourceKey);
    if (found) return found;
  }
  return await getBrowserFavoriteBySourceKey(sourceKey);
}

export async function vaultExportAllAsJson() {
  const res = await vaultListFavorites({});
  const list = res.items || [];
  const fullItems = [];
  for (const item of list) {
    if (item._metaOnly) {
      const full = await vaultGetItem(item.id);
      if (full) fullItems.push(full);
    } else {
      fullItems.push(item);
    }
  }
  return JSON.stringify(
    {
      app: 'AI Chat Vault',
      version: 1,
      exportedAt: Date.now(),
      count: fullItems.length,
      items: fullItems
    },
    null,
    2
  );
}

export async function vaultImportFromJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  const items = Array.isArray(parsed) ? parsed : (parsed.items || []);
  if (!Array.isArray(items)) {
    throw new Error('无效的备份文件格式');
  }
  let imported = 0;
  let updated = 0;
  for (const item of items) {
    if (!item || (!Array.isArray(item.messages) && !item.editedHtml)) continue;
    const res = await vaultSaveFavorite(item);
    if (res.isUpdate) updated++;
    else imported++;
  }
  return { imported, updated, total: imported + updated };
}

/**
 * Multi-level knowledge-base folder tree persistence (stored alongside data in Native / Folder / Browser).
 */
export async function vaultReadTree() {
  const status = await getStorageStatus();
  if (status.mode === 'native' && status.nativePath) {
    try {
      const res = await nativeReadTree(status.nativePath);
      if (res && res.ok && res.tree) return res.tree;
    } catch (_) {}
    return { version: 1, folders: [] };
  }
  if (status.mode === 'folder' && status.permission === 'granted') {
    const handle = await getStoredDirHandle();
    return await readTreeFromFolder(handle);
  }
  const saved = await getSettingValue('vault_tree', null);
  return saved && Array.isArray(saved.folders) ? saved : { version: 1, folders: [] };
}

export async function vaultSaveTree(tree) {
  const clean = {
    version: 1,
    folders: Array.isArray(tree?.folders) ? tree.folders : []
  };
  const status = await getStorageStatus();
  if (status.mode === 'native' && status.nativePath) {
    const res = await nativeSaveTree(status.nativePath, clean);
    if (!res || !res.ok) throw new Error((res && res.error) || '保存目录树失败');
    return clean;
  }
  if (status.mode === 'folder' && status.permission === 'granted') {
    const handle = await getStoredDirHandle();
    await writeTreeToFolder(handle, clean);
    return clean;
  }
  await setSettingValue('vault_tree', clean);
  return clean;
}

/**
 * Create a brand-new blank personal notebook document inside the knowledge base.
 */
export async function vaultCreateBlankNote({ title = '无标题文档', folderId = '', folder = DEFAULT_FOLDER } = {}) {
  const id = generateId();
  const initialHtml = '<p><br></p>';
  const res = await vaultSaveFavorite({
    id,
    sourceKey: '',
    docType: 'note',
    platform: 'other',
    mode: 'note',
    title,
    conversationTitle: '',
    sourceUrl: '',
    sourceTheme: 'light',
    messages: [],
    editedHtml: initialHtml,
    editedText: '',
    summary: '空白个人笔记',
    folderId,
    folder,
    tags: [],
    note: '',
    starred: false,
    wordCount: 0,
    features: { hasMath: false, hasSvg: false, hasCode: false, hasImage: false, hasTable: false, hasThinking: false }
  });
  return res.record;
}
