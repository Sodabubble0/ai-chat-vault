import { sanitizeFilename } from './constants.js';
import { getSettingValue, setSettingValue, deleteSettingValue } from './db.js';
import { generateStandaloneHtml } from './html-exporter.js';

const KEY_DIR_HANDLE = 'local_dir_handle';
const KEY_STORAGE_CONFIG = 'storage_config';

const DATA_DIR_NAME = '.vault-data';
const ITEMS_DIR_NAME = 'items';
const HTML_DIR_NAME = 'html';
const INDEX_FILE_NAME = 'index.json';

export const DEFAULT_STORAGE_CONFIG = {
  mode: 'browser', // 'native' | 'folder' | 'browser'
  folderName: '',
  nativePath: '',
  saveHtmlCopy: true
};

export async function getStorageConfig() {
  const cfg = await getSettingValue(KEY_STORAGE_CONFIG, null);
  return { ...DEFAULT_STORAGE_CONFIG, ...(cfg || {}) };
}

export async function saveStorageConfig(patch) {
  const cur = await getStorageConfig();
  const next = { ...cur, ...patch };
  await setSettingValue(KEY_STORAGE_CONFIG, next);
  return next;
}

export async function getStoredDirHandle() {
  return await getSettingValue(KEY_DIR_HANDLE, null);
}

export async function saveDirHandle(handle) {
  await setSettingValue(KEY_DIR_HANDLE, handle);
}

export async function clearDirHandle() {
  await deleteSettingValue(KEY_DIR_HANDLE);
}

export async function queryDirPermission(handle) {
  if (!handle || typeof handle.queryPermission !== 'function') return 'denied';
  try {
    return await handle.queryPermission({ mode: 'readwrite' });
  } catch (_) {
    return 'denied';
  }
}

export async function requestDirPermission(handle) {
  if (!handle || typeof handle.requestPermission !== 'function') return 'denied';
  try {
    return await handle.requestPermission({ mode: 'readwrite' });
  } catch (_) {
    return 'denied';
  }
}

export async function pickLocalDirectory() {
  if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') {
    throw new Error('当前浏览器不支持本地文件夹选择（请使用新版 Chrome 或 Edge）');
  }
  const handle = await window.showDirectoryPicker({
    id: 'ai-chat-vault-storage',
    mode: 'readwrite',
    startIn: 'documents'
  });
  await saveDirHandle(handle);
  const cfg = await saveStorageConfig({
    mode: 'folder',
    folderName: handle.name || '已选文件夹',
    saveHtmlCopy: true
  });
  return { handle, config: cfg };
}

async function getSubDir(parentHandle, name, create = true) {
  return await parentHandle.getDirectoryHandle(name, { create });
}

async function writeTextFile(dirHandle, filename, text) {
  const fileHandle = await dirHandle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(text);
  await writable.close();
}

async function readTextFile(dirHandle, filename) {
  try {
    const fileHandle = await dirHandle.getFileHandle(filename, { create: false });
    const file = await fileHandle.getFile();
    return await file.text();
  } catch (_) {
    return null;
  }
}

async function removeFileSafe(dirHandle, filename) {
  if (!filename) return;
  try {
    await dirHandle.removeEntry(filename);
  } catch (_) {}
}

export function buildHtmlFilename(record) {
  const shortId = String(record.id || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'item';
  const base = sanitizeFilename(record.title || 'AI对话收藏').slice(0, 56);
  return `${base}_${shortId}.html`;
}

async function readFolderIndex(rootHandle) {
  try {
    const dataDir = await getSubDir(rootHandle, DATA_DIR_NAME, false);
    const raw = await readTextFile(dataDir, INDEX_FILE_NAME);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (_) {
    return null;
  }
}

async function writeFolderIndex(rootHandle, indexObj) {
  const dataDir = await getSubDir(rootHandle, DATA_DIR_NAME, true);
  await writeTextFile(dataDir, INDEX_FILE_NAME, JSON.stringify(indexObj, null, 2));
}

function toIndexEntry(record) {
  return {
    id: record.id,
    sourceKey: record.sourceKey || '',
    htmlFilename: record.htmlFilename || '',
    title: record.title || '',
    updatedAt: record.updatedAt || record.createdAt || Date.now()
  };
}

/**
 * Write a FavoriteItem to the user's chosen local directory:
 *  - .vault-data/items/<id>.json  (full structured record for Library Reader)
 *  - html/<Title>_<shortId>.html  (standalone offline HTML readable directly in any browser)
 *  - .vault-data/index.json       (lightweight key/file index)
 */
export async function writeRecordToFolder(rootHandle, record, { saveHtmlCopy = true, oldHtmlFilename = '' } = {}) {
  const dataDir = await getSubDir(rootHandle, DATA_DIR_NAME, true);
  const itemsDir = await getSubDir(dataDir, ITEMS_DIR_NAME, true);

  const htmlFilename = saveHtmlCopy ? buildHtmlFilename(record) : (record.htmlFilename || '');
  const recordToSave = { ...record, htmlFilename };

  // 1. Write structured JSON item
  await writeTextFile(itemsDir, `${recordToSave.id}.json`, JSON.stringify(recordToSave));

  // 2. Write standalone offline HTML into html/ folder
  if (saveHtmlCopy) {
    const htmlDir = await getSubDir(rootHandle, HTML_DIR_NAME, true);
    if (oldHtmlFilename && oldHtmlFilename !== htmlFilename) {
      await removeFileSafe(htmlDir, oldHtmlFilename);
    }
    const htmlContent = await generateStandaloneHtml(recordToSave, {
      theme: recordToSave.sourceTheme || 'light'
    });
    await writeTextFile(htmlDir, htmlFilename, htmlContent);
  }

  // 3. Update index.json
  const idx = (await readFolderIndex(rootHandle)) || { version: 1, entries: {} };
  if (!idx.entries || typeof idx.entries !== 'object') idx.entries = {};
  idx.entries[recordToSave.id] = toIndexEntry(recordToSave);
  await writeFolderIndex(rootHandle, idx);

  return recordToSave;
}

export async function deleteRecordFromFolder(rootHandle, id) {
  try {
    const dataDir = await getSubDir(rootHandle, DATA_DIR_NAME, false);
    const itemsDir = await getSubDir(dataDir, ITEMS_DIR_NAME, false);

    // Check previous htmlFilename before deleting
    let htmlFilename = '';
    const idx = await readFolderIndex(rootHandle);
    if (idx && idx.entries && idx.entries[id]) {
      htmlFilename = idx.entries[id].htmlFilename || '';
      delete idx.entries[id];
      await writeFolderIndex(rootHandle, idx);
    } else {
      const raw = await readTextFile(itemsDir, `${id}.json`);
      if (raw) {
        try {
          htmlFilename = JSON.parse(raw).htmlFilename || '';
        } catch (_) {}
      }
    }

    await removeFileSafe(itemsDir, `${id}.json`);

    if (htmlFilename) {
      try {
        const htmlDir = await getSubDir(rootHandle, HTML_DIR_NAME, false);
        await removeFileSafe(htmlDir, htmlFilename);
      } catch (_) {}
    }
  } catch (_) {}
}

export async function readRecordFromFolder(rootHandle, id) {
  try {
    const dataDir = await getSubDir(rootHandle, DATA_DIR_NAME, false);
    const itemsDir = await getSubDir(dataDir, ITEMS_DIR_NAME, false);
    const raw = await readTextFile(itemsDir, `${id}.json`);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

export async function readAllRecordsFromFolder(rootHandle) {
  const records = [];
  try {
    const dataDir = await getSubDir(rootHandle, DATA_DIR_NAME, false);
    const itemsDir = await getSubDir(dataDir, ITEMS_DIR_NAME, false);
    for await (const [name, handle] of itemsDir.entries()) {
      if (handle.kind !== 'file' || !name.endsWith('.json')) continue;
      try {
        const file = await handle.getFile();
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (parsed && parsed.id) records.push(parsed);
      } catch (_) {}
    }
  } catch (_) {
    // Folder hasn't been initialized with .vault-data yet -> empty list
  }
  return records;
}

export async function getFolderSavedKeysByPrefix(rootHandle, prefix = '') {
  const out = {};
  const idx = await readFolderIndex(rootHandle);
  if (idx && idx.entries) {
    for (const entry of Object.values(idx.entries)) {
      if (entry.sourceKey && (!prefix || entry.sourceKey.startsWith(prefix))) {
        out[entry.sourceKey] = entry.id;
      }
    }
    return out;
  }
  const all = await readAllRecordsFromFolder(rootHandle);
  for (const r of all) {
    if (r.sourceKey && (!prefix || r.sourceKey.startsWith(prefix))) {
      out[r.sourceKey] = r.id;
    }
  }
  return out;
}

export async function findFolderRecordBySourceKey(rootHandle, sourceKey) {
  if (!sourceKey) return null;
  const idx = await readFolderIndex(rootHandle);
  if (idx && idx.entries) {
    for (const entry of Object.values(idx.entries)) {
      if (entry.sourceKey === sourceKey) {
        return await readRecordFromFolder(rootHandle, entry.id);
      }
    }
    return null;
  }
  const all = await readAllRecordsFromFolder(rootHandle);
  return all.find((r) => r.sourceKey === sourceKey) || null;
}

export async function readTreeFromFolder(rootHandle) {
  try {
    const dataDir = await getSubDir(rootHandle, DATA_DIR_NAME, false);
    const raw = await readTextFile(dataDir, 'tree.json');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.folders)) return parsed;
    }
  } catch (_) {}
  return { version: 1, folders: [] };
}

export async function writeTreeToFolder(rootHandle, tree) {
  const dataDir = await getSubDir(rootHandle, DATA_DIR_NAME, true);
  await writeTextFile(dataDir, 'tree.json', JSON.stringify(tree, null, 2));
}
