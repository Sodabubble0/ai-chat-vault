import { MSG, getPlatformInfo, formatTime } from '../shared/constants.js';
import { vaultListFavorites, getStorageStatus } from '../shared/vault-store.js';

const totalCountEl = document.getElementById('totalCount');
const pageCardEl = document.getElementById('pageCard');
const platformDotEl = document.getElementById('platformDot');
const pagePlatformTextEl = document.getElementById('pagePlatformText');
const captureConvBtn = document.getElementById('captureConvBtn');
const openLibraryBtn = document.getElementById('openLibraryBtn');
const recentListEl = document.getElementById('recentList');
const storageBarEl = document.getElementById('storageBar');
const storageBarTextEl = document.getElementById('storageBarText');
const storageSettingBtn = document.getElementById('storageSettingBtn');

let activeTabId = null;

function openLibrary(itemId = '', action = '') {
  chrome.runtime.sendMessage({ type: MSG.OPEN_LIBRARY, itemId, action });
  window.close();
}

openLibraryBtn.addEventListener('click', () => openLibrary());
storageSettingBtn.addEventListener('click', () => openLibrary('', 'storage'));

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
    const res = await chrome.tabs.sendMessage(tab.id, { type: MSG.GET_PAGE_STATUS });
    if (res && res.ok) {
      const plat = getPlatformInfo(res.platform);
      platformDotEl.style.background = plat.color;
      pagePlatformTextEl.textContent = `当前页：${plat.name}（${res.turnCount} 条回答）`;
      pageCardEl.style.display = 'flex';
    }
  } catch (_) {
    // Current tab is not a supported AI page
  }
}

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
    captureConvBtn.textContent = '收藏失败';
  }
});

loadStorageAndRecent();
probeActiveTab();
