import { MSG } from '../shared/constants.js';
import {
  vaultSaveFavorite,
  vaultUpdateFavorite,
  vaultDeleteFavorite,
  vaultGetFavoriteBySourceKey,
  vaultGetSavedKeysByPrefix,
  vaultListFavorites
} from '../shared/vault-store.js';

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchImageAsDataUrl(url) {
  const resp = await fetch(url, { credentials: 'include' });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}`);
  }
  const contentType = resp.headers.get('content-type') || 'image/png';
  const mime = contentType.split(';')[0].trim();
  const buf = await resp.arrayBuffer();
  if (buf.byteLength > 15 * 1024 * 1024) {
    throw new Error('Image too large');
  }
  const b64 = arrayBufferToBase64(buf);
  return `data:${mime};base64,${b64}`;
}

async function openOrFocusLibrary(itemId = '', action = '') {
  const baseUrl = chrome.runtime.getURL('src/library/library.html');
  const params = new URLSearchParams();
  if (itemId) params.set('id', itemId);
  if (action) params.set('action', action);
  const hash = params.toString();
  const targetUrl = hash ? `${baseUrl}#${hash}` : baseUrl;

  const tabs = await chrome.tabs.query({ url: `${baseUrl}*` });
  if (tabs.length > 0) {
    const tab = tabs[0];
    await chrome.tabs.update(tab.id, { url: targetUrl, active: true });
    if (tab.windowId !== undefined) {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
  } else {
    await chrome.tabs.create({ url: targetUrl });
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) return false;

  (async () => {
    try {
      switch (message.type) {
        case MSG.SAVE_FAVORITE: {
          const result = await vaultSaveFavorite(message.payload);
          sendResponse({
            ok: true,
            record: result.record,
            isUpdate: result.isUpdate,
            storageMode: result.storageMode,
            folderName: result.folderName,
            stagedNeedsAuth: result.stagedNeedsAuth
          });
          break;
        }
        case MSG.UPDATE_FAVORITE: {
          const record = await vaultUpdateFavorite(message.id, message.patch || {});
          sendResponse({ ok: true, record });
          break;
        }
        case MSG.DELETE_FAVORITE: {
          await vaultDeleteFavorite(message.id);
          sendResponse({ ok: true });
          break;
        }
        case MSG.GET_FAVORITE_BY_KEY: {
          const record = await vaultGetFavoriteBySourceKey(message.sourceKey);
          sendResponse({ ok: true, record });
          break;
        }
        case MSG.GET_SAVED_KEYS: {
          const keys = await vaultGetSavedKeysByPrefix(message.prefix || '');
          sendResponse({ ok: true, keys });
          break;
        }
        case MSG.LIST_FAVORITES: {
          const res = await vaultListFavorites(message.filters || {});
          sendResponse({ ok: true, items: res.items, needsPermission: res.needsPermission, status: res.status });
          break;
        }
        case MSG.FETCH_IMAGE_DATA_URL: {
          try {
            const dataUrl = await fetchImageAsDataUrl(message.url);
            sendResponse({ ok: true, dataUrl });
          } catch (_) {
            // Gracefully fall back to original URL if a third-party host blocks CORS
            sendResponse({ ok: false });
          }
          break;
        }
        case MSG.CAPTURE_VISIBLE_TAB: {
          try {
            const winId = _sender?.tab?.windowId;
            const dataUrl = await chrome.tabs.captureVisibleTab(winId, { format: 'png' });
            sendResponse({ ok: true, dataUrl });
          } catch (err) {
            sendResponse({ ok: false, error: err.message || String(err) });
          }
          break;
        }
        case MSG.OPEN_LIBRARY: {
          await openOrFocusLibrary(message.itemId || '', message.action || '');
          sendResponse({ ok: true });
          break;
        }
        default:
          sendResponse({ ok: false, error: 'Unknown message type' });
      }
    } catch (err) {
      console.error('[AI Chat Vault BG]', message.type, err);
      sendResponse({ ok: false, error: err.message || String(err) });
    }
  })();

  return true;
});

chrome.commands.onCommand.addListener((command) => {
  if (command === 'open-library') {
    openOrFocusLibrary();
  }
});
