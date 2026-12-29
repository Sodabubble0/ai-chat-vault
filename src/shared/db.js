import { DEFAULT_FOLDER } from './constants.js';

const DB_NAME = 'AIChatVaultDB';
const DB_VERSION = 2;
const STORE_FAVORITES = 'favorites';
const STORE_SETTINGS = 'settings';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      dbPromise = null;
      reject(new Error('本地数据库打开超时'));
    }, 8000);

    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(val);
    };

    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_FAVORITES)) {
          const store = db.createObjectStore(STORE_FAVORITES, { keyPath: 'id' });
          store.createIndex('sourceKey', 'sourceKey', { unique: false });
          store.createIndex('platform', 'platform', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
          store.createIndex('updatedAt', 'updatedAt', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
          db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onclose = () => {
          dbPromise = null;
        };
        db.onversionchange = () => {
          try { db.close(); } catch (_) {}
          dbPromise = null;
        };
        finish(resolve, db);
      };
      req.onerror = () => {
        dbPromise = null;
        finish(reject, req.error || new Error('打开本地数据库失败'));
      };
      req.onblocked = () => {
        dbPromise = null;
        finish(reject, new Error('本地数据库被其他标签页锁定，请重试'));
      };
    } catch (err) {
      dbPromise = null;
      finish(reject, err);
    }
  });
  return dbPromise;
}

export async function getSettingValue(key, defaultValue = null) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readonly');
    const req = tx.objectStore(STORE_SETTINGS).get(key);
    req.onsuccess = () => resolve(req.result ? req.result.value : defaultValue);
    req.onerror = () => reject(req.error);
  });
}

export async function setSettingValue(key, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({ key, value });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteSettingValue(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).delete(key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllBrowserFavorites() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVORITES, 'readwrite');
    tx.objectStore(STORE_FAVORITES).clear();
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getBrowserFavoriteCount() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVORITES, 'readonly');
    const req = tx.objectStore(STORE_FAVORITES).count();
    req.onsuccess = () => resolve(req.result || 0);
    req.onerror = () => reject(req.error);
  });
}

export function buildSearchIndex(item) {
  const parts = [
    item.title || '',
    item.conversationTitle || '',
    item.folder || '',
    item.note || '',
    ...(item.tags || [])
  ];
  for (const m of item.messages || []) {
    if (m.text) parts.push(m.text);
    if (Array.isArray(m.latexSources)) parts.push(m.latexSources.join(' '));
  }
  return parts.join('\n').toLowerCase();
}

export function generateId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `fav_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function saveFavorite(payload) {
  const db = await openDB();
  const now = Date.now();

  // Check if an entry with the same sourceKey already exists -> update instead of duplicate
  let existing = null;
  if (payload.sourceKey) {
    existing = await getFavoriteBySourceKey(payload.sourceKey);
  }

  const record = {
    id: existing ? existing.id : (payload.id || generateId()),
    sourceKey: payload.sourceKey || '',
    platform: payload.platform || 'chatgpt',
    mode: payload.mode || 'qa',
    title: (payload.title || '未命名收藏').trim(),
    conversationTitle: payload.conversationTitle || '',
    sourceUrl: payload.sourceUrl || '',
    sourceTheme: payload.sourceTheme || 'light',
    messages: Array.isArray(payload.messages) ? payload.messages : [],
    summary: payload.summary || '',
    features: payload.features || {
      hasMath: false,
      hasSvg: false,
      hasCode: false,
      hasImage: false,
      hasTable: false,
      hasThinking: false
    },
    tags: Array.isArray(payload.tags)
      ? payload.tags
      : (existing ? existing.tags : []),
    folder: payload.folder || (existing ? existing.folder : DEFAULT_FOLDER),
    note: payload.note !== undefined ? payload.note : (existing ? existing.note : ''),
    starred: payload.starred !== undefined ? payload.starred : (existing ? existing.starred : false),
    createdAt: existing ? existing.createdAt : (payload.createdAt || now),
    updatedAt: now
  };
  record.searchIndex = buildSearchIndex(record);

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVORITES, 'readwrite');
    const store = tx.objectStore(STORE_FAVORITES);
    store.put(record);
    tx.oncomplete = () => resolve({ record, isUpdate: Boolean(existing) });
    tx.onerror = () => reject(tx.error);
  });
}

export async function updateFavorite(id, patch) {
  const db = await openDB();
  const existing = await getFavorite(id);
  if (!existing) throw new Error('Favorite not found');

  const updated = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: Date.now()
  };
  updated.searchIndex = buildSearchIndex(updated);

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVORITES, 'readwrite');
    tx.objectStore(STORE_FAVORITES).put(updated);
    tx.oncomplete = () => resolve(updated);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getFavorite(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVORITES, 'readonly');
    const req = tx.objectStore(STORE_FAVORITES).get(id);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function getFavoriteBySourceKey(sourceKey) {
  if (!sourceKey) return null;
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVORITES, 'readonly');
    const idx = tx.objectStore(STORE_FAVORITES).index('sourceKey');
    const req = idx.get(sourceKey);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function getSavedKeysByPrefix(prefix) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVORITES, 'readonly');
    const idx = tx.objectStore(STORE_FAVORITES).index('sourceKey');
    const result = {};
    const req = idx.openCursor();
    req.onsuccess = (e) => {
      const cursor = e.target.result;
      if (cursor) {
        const key = cursor.key;
        if (typeof key === 'string' && (!prefix || key.startsWith(prefix))) {
          result[key] = cursor.value.id;
        }
        cursor.continue();
      } else {
        resolve(result);
      }
    };
    req.onerror = () => reject(req.error);
  });
}

export async function listFavorites({
  platform = 'all',
  folder = 'all',
  tag = '',
  starredOnly = false,
  feature = 'all',
  query = '',
  sortBy = 'updatedAt',
  limit = 0
} = {}) {
  const db = await openDB();
  const all = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVORITES, 'readonly');
    const req = tx.objectStore(STORE_FAVORITES).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });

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

  if (limit > 0) {
    filtered = filtered.slice(0, limit);
  }
  return filtered;
}

export async function deleteFavorite(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVORITES, 'readwrite');
    tx.objectStore(STORE_FAVORITES).delete(id);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function exportAllAsJson() {
  const items = await listFavorites({});
  return JSON.stringify(
    {
      app: 'AI Chat Vault',
      version: 1,
      exportedAt: Date.now(),
      count: items.length,
      items
    },
    null,
    2
  );
}

export async function importFromJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  const items = Array.isArray(parsed) ? parsed : (parsed.items || []);
  if (!Array.isArray(items)) {
    throw new Error('无效的备份文件格式');
  }
  let imported = 0;
  let updated = 0;
  for (const item of items) {
    if (!item || !Array.isArray(item.messages)) continue;
    const res = await saveFavorite(item);
    if (res.isUpdate) updated++;
    else imported++;
  }
  return { imported, updated, total: imported + updated };
}
