import { MSG, getPlatformInfo, formatTime } from '../shared/constants.js';
import { vaultListFavorites, getStorageStatus } from '../shared/vault-store.js';

const totalCountEl = document.getElementById('totalCount');
const pageCardEl = document.getElementById('pageCard');
const pageDisconnectCardEl = document.getElementById('pageDisconnectCard');
const platformDotEl = document.getElementById('platformDot');
const pagePlatformTextEl = document.getElementById('pagePlatformText');
const captureLatestBtn = document.getElementById('captureLatestBtn');
const captureConvBtn = document.getElementById('captureConvBtn');
const rescanBtn = document.getElementById('rescanBtn');
const copyDiagBtn = document.getElementById('copyDiagBtn');
const reloadTabBtn = document.getElementById('reloadTabBtn');
const openLibraryBtn = document.getElementById('openLibraryBtn');
const recentListEl = document.getElementById('recentList');
const storageBarEl = document.getElementById('storageBar');
const storageBarTextEl = document.getElementById('storageBarText');
const storageSettingBtn = document.getElementById('storageSettingBtn');

let activeTabId = null;

const SUPPORTED_HOST_RE = /^https:\/\/(([^/]+\.)?chatgpt\.com|chat\.openai\.com|chat\.deepseek\.com|claude\.ai|gemini\.google\.com)\//i;

function openLibrary(itemId = '', action = '') {
  chrome.runtime.sendMessage({ type: MSG.OPEN_LIBRARY, itemId, action });
  window.close();
}

openLibraryBtn.addEventListener('click', () => openLibrary());
storageSettingBtn.addEventListener('click', () => openLibrary('', 'storage'));

reloadTabBtn.addEventListener('click', async () => {
  if (!activeTabId) return;
  await chrome.tabs.reload(activeTabId);
  window.close();
});

function renderPageStatus(res) {
  const plat = getPlatformInfo(res.platform);
  platformDotEl.style.background = plat.color;
  const visibleCount = typeof res.visibleCount === 'number' ? res.visibleCount : res.turnCount;
  if (res.turnCount > 0 && visibleCount < res.turnCount) {
    pagePlatformTextEl.textContent = `${plat.name}（${res.turnCount} 回答 · ${visibleCount} 按钮可见）`;
  } else {
    pagePlatformTextEl.textContent = `${plat.name}（${res.turnCount} 条回答）`;
  }
  pageCardEl.style.display = 'flex';
  pageDisconnectCardEl.style.display = 'none';
}

async function loadStorageAndRecent() {
  try {
    const status = await getStorageStatus();
    storageBarEl.classList.remove('folder-ok', 'folder-warn');
    if (status.mode === 'native') {
      storageBarEl.classList.add('folder-ok');
      storageBarTextEl.textContent = `💾 永久直存：${status.nativePath}`;
      storageBarTextEl.title = status.nativePath;
      storageSettingBtn.textContent = '更改位置';
    } else if (status.mode === 'folder') {
      if (status.permission === 'granted') {
        storageBarEl.classList.add('folder-ok');
        storageBarTextEl.textContent = `📁 已存至文件夹：${status.folderName}`;
        storageSettingBtn.textContent = '更改位置';
      } else {
        storageBarEl.classList.add('folder-warn');
        storageBarTextEl.textContent = `🔒 待授权文件夹：${status.folderName}`;
        storageSettingBtn.textContent = '去授权';
      }
    } else {
      storageBarEl.classList.add('folder-warn');
      storageBarTextEl.textContent = '⚠ 当前存 C 盘默认位置';
      storageSettingBtn.textContent = '设到 D/E 盘';
    }

    const res = await vaultListFavorites({});
    const all = res.items || [];
    totalCountEl.textContent = res.needsPermission ? '待授权' : String(all.length);

    if (res.nativeDisconnected) {
      storageBarEl.classList.remove('folder-ok');
      storageBarEl.classList.add('folder-warn');
      storageBarTextEl.textContent = `⚠ 本地桥接暂未响应（${res.error || '请检查配置'}）`;
      recentListEl.innerHTML = `<div class="empty-tip">无法连接本地存储目录，请点上方「更改位置」检查或重装桥接脚本</div>`;
      return;
    }

    if (res.needsPermission) {
      recentListEl.innerHTML = `<div class="empty-tip">浏览器重启后需点击上方「去授权」解锁文件夹 <strong>${status.folderName}</strong> 以读取收藏</div>`;
      return;
    }

    const recent = all.slice(0, 5);
    if (!recent.length) return;

    recentListEl.innerHTML = '';
    for (const item of recent) {
      const plat = getPlatformInfo(item.platform);
      const div = document.createElement('div');
      div.className = 'recent-item';
      div.innerHTML = `
        <div class="recent-item-title"></div>
        <div class="recent-item-meta">
          <span class="plat-badge" style="color:${plat.color}">${plat.name}</span>
          <span>${formatTime(item.updatedAt || item.createdAt)}</span>
        </div>
      `;
      div.querySelector('.recent-item-title').textContent = item.title || '未命名收藏';
      div.addEventListener('click', () => openLibrary(item.id));
      recentListEl.appendChild(div);
    }
  } catch (err) {
    console.error('[Popup] Load error:', err);
  }
}

async function probeActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return;
    activeTabId = tab.id;
    try {
      const res = await chrome.tabs.sendMessage(tab.id, { type: MSG.GET_PAGE_STATUS });
      if (res && res.ok) {
        renderPageStatus(res);
        return;
      }
    } catch (_) {
      // Content script not reachable on this tab
    }
    if (tab.url && SUPPORTED_HOST_RE.test(tab.url)) {
      pageCardEl.style.display = 'none';
      pageDisconnectCardEl.style.display = 'flex';
    }
  } catch (_) {}
}

captureLatestBtn.addEventListener('click', async () => {
  if (!activeTabId) return;
  captureLatestBtn.disabled = true;
  captureLatestBtn.textContent = '抓取中...';
  try {
    const res = await chrome.tabs.sendMessage(activeTabId, { type: MSG.CAPTURE_LATEST_TURN });
    if (res && res.ok) {
      captureLatestBtn.textContent = '已收藏 ✓';
      await loadStorageAndRecent();
      setTimeout(() => {
        captureLatestBtn.disabled = false;
        captureLatestBtn.textContent = '★ 收藏最新回答';
      }, 1600);
    } else {
      captureLatestBtn.textContent = (res && res.error) || '收藏失败';
      setTimeout(() => {
        captureLatestBtn.disabled = false;
        captureLatestBtn.textContent = '★ 收藏最新回答';
      }, 2200);
    }
  } catch (_) {
    captureLatestBtn.disabled = false;
    captureLatestBtn.textContent = '请先刷新页面';
  }
});

captureConvBtn.addEventListener('click', async () => {
  if (!activeTabId) return;
  captureConvBtn.disabled = true;
  captureConvBtn.textContent = '抓取中...';
  try {
    const res = await chrome.tabs.sendMessage(activeTabId, { type: MSG.CAPTURE_CONVERSATION });
    if (res && res.ok) {
      captureConvBtn.textContent = '已收藏 ✓';
      await loadStorageAndRecent();
      setTimeout(() => {
        captureConvBtn.disabled = false;
        captureConvBtn.textContent = '收藏整篇对话';
      }, 1600);
    } else {
      captureConvBtn.textContent = (res && res.error) || '收藏失败';
      setTimeout(() => {
        captureConvBtn.disabled = false;
        captureConvBtn.textContent = '收藏整篇对话';
      }, 2000);
    }
  } catch (_) {
    captureConvBtn.disabled = false;
    captureConvBtn.textContent = '请先刷新页面';
  }
});

rescanBtn.addEventListener('click', async () => {
  if (!activeTabId) return;
  rescanBtn.textContent = '扫描中...';
  try {
    const res = await chrome.tabs.sendMessage(activeTabId, { type: MSG.RESCAN_PAGE });
    if (res && res.ok) {
      rescanBtn.textContent = `已刷新 (${res.visibleCount}/${res.turnCount})`;
      await probeActiveTab();
      setTimeout(() => { rescanBtn.textContent = '刷新按钮'; }, 1800);
    } else {
      rescanBtn.textContent = '扫描失败';
      setTimeout(() => { rescanBtn.textContent = '刷新按钮'; }, 1800);
    }
  } catch (_) {
    rescanBtn.textContent = '需刷新页';
    setTimeout(() => { rescanBtn.textContent = '刷新按钮'; }, 1800);
  }
});

copyDiagBtn.addEventListener('click', async () => {
  if (!activeTabId) return;
  copyDiagBtn.textContent = '获取中...';
  try {
    const res = await chrome.tabs.sendMessage(activeTabId, { type: MSG.GET_PAGE_DIAGNOSTICS });
    if (res && res.ok && res.diagnostics) {
      await navigator.clipboard.writeText(JSON.stringify(res.diagnostics, null, 2));
      copyDiagBtn.textContent = '已复制 ✓';
    } else {
      copyDiagBtn.textContent = '获取失败';
    }
  } catch (_) {
    copyDiagBtn.textContent = '未连接';
  }
  setTimeout(() => { copyDiagBtn.textContent = '复制诊断'; }, 1800);
});

loadStorageAndRecent();
probeActiveTab();
