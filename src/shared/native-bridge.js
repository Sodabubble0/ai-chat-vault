/**
 * Client wrapper for Chrome/Edge Native Messaging Host (com.aichatvault.native).
 * Enables permanent, zero-prompt direct disk read/write to any Windows folder (D:\, E:\, etc.).
 */

export const NATIVE_HOST_NAME = 'com.aichatvault.native';

export function sendNative(message, { timeoutMs = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!chrome?.runtime?.sendNativeMessage) {
      reject(new Error('当前环境不支持 Native Messaging'));
      return;
    }
    let settled = false;
    let timer = null;
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`本地直存桥接响应超时（>${Math.round(timeoutMs / 1000)}秒），请稍后重试`));
      }, timeoutMs);
    }
    const finish = (fn, val) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn(val);
    };
    try {
      chrome.runtime.sendNativeMessage(NATIVE_HOST_NAME, message, (response) => {
        const lastErr = chrome.runtime.lastError;
        if (lastErr) {
          finish(reject, new Error(lastErr.message || '无法连接本地直存桥接'));
          return;
        }
        if (!response) {
          finish(reject, new Error('本地直存桥接未返回数据'));
          return;
        }
        finish(resolve, response);
      });
    } catch (err) {
      finish(reject, err);
    }
  });
}

export async function pingNativeHost() {
  try {
    const res = await sendNative({ action: 'ping' }, { timeoutMs: 5000 });
    return { available: Boolean(res && res.ok), info: res };
  } catch (err) {
    return { available: false, error: err.message || String(err) };
  }
}

export async function nativeValidateDir(baseDir) {
  return await sendNative({ action: 'validate_dir', baseDir }, { timeoutMs: 10000 });
}

export async function nativePickFolder(initialDir = '') {
  return await sendNative({ action: 'pick_folder', initialDir }, { timeoutMs: 300000 });
}

export async function nativeOpenFolder(baseDir, subDir = '') {
  return await sendNative({ action: 'open_folder', baseDir, subDir }, { timeoutMs: 8000 });
}

export async function nativeSaveItem(baseDir, record, htmlContent = '', saveHtmlCopy = true) {
  return await sendNative(
    {
      action: 'save_item',
      baseDir,
      record,
      htmlContent,
      saveHtmlCopy
    },
    { timeoutMs: 25000 }
  );
}

export async function nativeListItems(baseDir, filters = {}) {
  return await sendNative({ action: 'list_items', baseDir, filters });
}

/**
 * Reassemble full item JSON across safe <500KB chunks (avoids Chrome's 1MB native response limit).
 */
export async function nativeGetFullItem(baseDir, id) {
  const first = await sendNative({
    action: 'get_item_chunk',
    baseDir,
    id,
    chunkIndex: 0
  });
  if (!first || !first.ok) {
    return null;
  }
  const parts = [first.chunk || ''];
  const total = Number(first.totalChunks || 1);
  for (let i = 1; i < total; i++) {
    const next = await sendNative({
      action: 'get_item_chunk',
      baseDir,
      id,
      chunkIndex: i
    });
    if (!next || !next.ok) {
      throw new Error(next?.error || '分片读取失败');
    }
    parts.push(next.chunk || '');
  }
  return JSON.parse(parts.join(''));
}

export async function nativeDeleteItem(baseDir, id) {
  return await sendNative({ action: 'delete_item', baseDir, id });
}

export async function nativeGetSavedKeys(baseDir, prefix = '') {
  return await sendNative({ action: 'get_saved_keys', baseDir, prefix });
}

export async function nativeFindBySourceKey(baseDir, sourceKey) {
  return await sendNative({ action: 'find_by_source_key', baseDir, sourceKey });
}

export async function nativeReadTree(baseDir) {
  return await sendNative({ action: 'read_tree', baseDir });
}

export async function nativeSaveTree(baseDir, tree) {
  return await sendNative({ action: 'save_tree', baseDir, tree });
}
