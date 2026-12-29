(function () {
  const NS = (window.__AI_VAULT__ = window.__AI_VAULT__ || {});

  const adapter = NS.getAdapter && NS.getAdapter();
  if (!adapter) return;

  const MSG = {
    SAVE_FAVORITE: 'VAULT_SAVE_FAVORITE',
    UPDATE_FAVORITE: 'VAULT_UPDATE_FAVORITE',
    GET_SAVED_KEYS: 'VAULT_GET_SAVED_KEYS',
    OPEN_LIBRARY: 'VAULT_OPEN_LIBRARY',
    CAPTURE_CONVERSATION: 'VAULT_CAPTURE_CONVERSATION',
    CAPTURE_LATEST_TURN: 'VAULT_CAPTURE_LATEST_TURN',
    GET_PAGE_STATUS: 'VAULT_GET_PAGE_STATUS',
    RESCAN_PAGE: 'VAULT_RESCAN_PAGE',
    GET_PAGE_DIAGNOSTICS: 'VAULT_GET_PAGE_DIAGNOSTICS'
  };

  let savedKeyMap = {};
  let lastUrl = location.href;
  let saveInFlight = false;
  let lastError = '';
  let lastScanStats = { turnCount: 0, mountedCount: 0, visibleCount: 0 };

  // containerEl -> { dock, host, setState, setTheme, turnId, anchorMode }
  const activeDocks = new Map();

  const DOCK_INLINE_STYLE = [
    'display:flex !important',
    'align-items:center !important',
    'gap:6px !important',
    'margin:8px 0 4px 0 !important',
    'padding:0 !important',
    'min-height:28px !important',
    'width:fit-content !important',
    'visibility:visible !important',
    'opacity:1 !important',
    'pointer-events:auto !important',
    'position:relative !important',
    'z-index:20 !important'
  ].join(';');

  /**
   * Robust message sender with timeout + automatic retry for sleeping MV3 Service Workers.
   */
  async function sendMessageWithRetry(message, retries = 3, timeoutMs = 15000) {
    let lastErr = null;
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        if (!chrome?.runtime?.id) {
          throw new Error('EXTENSION_INVALIDATED');
        }
        const res = await new Promise((resolve, reject) => {
          let settled = false;
          const timer = setTimeout(() => {
            if (settled) return;
            settled = true;
            reject(new Error('后台服务响应超时'));
          }, timeoutMs);
          try {
            chrome.runtime.sendMessage(message, (reply) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              const err = chrome.runtime.lastError;
              if (err) {
                reject(new Error(err.message || '后台通信失败'));
              } else {
                resolve(reply);
              }
            });
          } catch (err) {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(err);
          }
        });
        if (res !== undefined) return res;
        lastErr = new Error('后台服务暂未响应');
      } catch (err) {
        const msg = String(err?.message || err || '');
        if (/Extension context invalidated/i.test(msg) || msg === 'EXTENSION_INVALIDATED') {
          throw new Error('插件刚刚更新过，请按 F5 刷新当前页面后再点击收藏');
        }
        lastErr = err;
      }
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 260 * attempt));
      }
    }
    throw lastErr || new Error('连接插件后台失败，请刷新页面后重试');
  }

  function isTurnSaved(turnId) {
    const convId = adapter.getConversationId();
    const qaKey = `${adapter.id}:${convId}:${turnId}:qa`;
    const ansKey = `${adapter.id}:${convId}:${turnId}:answer`;
    return Boolean(savedKeyMap[qaKey] || savedKeyMap[ansKey]);
  }

  function syncSavedStates() {
    const theme = adapter.detectTheme ? adapter.detectTheme() : 'light';
    for (const entry of activeDocks.values()) {
      try {
        if (entry.setTheme) entry.setTheme(theme);
        entry.setState(isTurnSaved(entry.turnId) ? 'saved' : 'idle');
      } catch (_) {}
    }
  }

  /**
   * Non-blocking background refresh of saved-key badges. Never blocks UI injection!
   */
  let keysRefreshToken = 0;
  function refreshSavedKeysAsync() {
    const token = ++keysRefreshToken;
    const prefix = `${adapter.id}:${adapter.getConversationId()}:`;
    sendMessageWithRetry({ type: MSG.GET_SAVED_KEYS, prefix }, 2, 6000)
      .then((res) => {
        if (token !== keysRefreshToken) return;
        if (res && res.ok && res.keys) {
          savedKeyMap = res.keys;
          syncSavedStates();
        }
      })
      .catch(() => {
        // Silent: button still works even if badge sync fails
      });
  }

  function openLibrary(itemId) {
    sendMessageWithRetry({ type: MSG.OPEN_LIBRARY, itemId: itemId || '' }, 2, 6000).catch(() => {});
  }

  async function updateMeta(id, patch) {
    try {
      await sendMessageWithRetry({ type: MSG.UPDATE_FAVORITE, id, patch }, 2, 12000);
    } catch (_) {}
  }

  /**
   * Always re-resolve the live DOM turn from its container before capturing,
   * eliminating stale-closure failures when ChatGPT's React re-renders turn nodes!
   */
  function resolveFreshTurn(containerEl, fallbackTurn) {
    if (typeof adapter.resolveTurnFromContainer === 'function' && containerEl && containerEl.isConnected) {
      const fresh = adapter.resolveTurnFromContainer(containerEl);
      if (fresh) return fresh;
    }
    if (fallbackTurn && fallbackTurn.contentEl && fallbackTurn.contentEl.isConnected) {
      return fallbackTurn;
    }
    const turns = adapter.getAssistantTurns();
    if (containerEl) {
      const matched = turns.find(
        (t) => t.containerEl === containerEl || t.containerEl.contains(containerEl) || containerEl.contains(t.containerEl)
      );
      if (matched) return matched;
    }
    return fallbackTurn;
  }

  async function handleSaveTurn(containerEl, fallbackTurn, mode, control) {
    if (saveInFlight) {
      NS.showToastMessage('正在保存上一条内容，请稍候 1 秒...', false);
      return { ok: false, error: '正在保存中，请稍候' };
    }
    const turn = resolveFreshTurn(containerEl, fallbackTurn);
    if (!turn || !turn.contentEl) {
      NS.showToastMessage('未定位到当前回答节点，请稍微滚动或刷新页面后重试。', true);
      return { ok: false, error: '未定位到当前回答节点' };
    }
    if (turn.isStreaming) {
      NS.showToastMessage('AI 正在生成回答中，请等待输出完成后再收藏。', true);
      return { ok: false, error: 'AI 正在生成回答中' };
    }

    saveInFlight = true;
    if (control) control.setState('saving');
    try {
      const payload = await NS.captureTurn(adapter, turn, mode);
      const res = await sendMessageWithRetry({ type: MSG.SAVE_FAVORITE, payload }, 3, 30000);
      if (!res || !res.ok) {
        throw new Error((res && res.error) || '保存失败');
      }
      savedKeyMap[payload.sourceKey] = res.record.id;
      if (control) control.setState('saved');
      syncSavedStates();

      NS.showSavedToast({
        record: res.record,
        isUpdate: res.isUpdate,
        storageMode: res.storageMode,
        folderName: res.folderName,
        stagedNeedsAuth: res.stagedNeedsAuth,
        onUpdateMeta: updateMeta,
        onOpenLibrary: openLibrary
      });
      return { ok: true, record: res.record };
    } catch (err) {
      console.warn('[AI Chat Vault] Save turn failed:', err);
      if (control) control.setState(isTurnSaved(turn.turnId) ? 'saved' : 'idle');
      NS.showToastMessage(`收藏失败：${err.message || '请刷新页面后重试'}`, true);
      return { ok: false, error: err.message || '保存失败' };
    } finally {
      saveInFlight = false;
    }
  }

  async function handleSaveLatestTurn() {
    const turns = adapter.getAssistantTurns().filter((t) => hasMeaningfulContent(t));
    if (!turns.length) {
      NS.showToastMessage('当前页面未检测到可收藏的 AI 回答，请稍等或滚动页面后再试。', true);
      return { ok: false, error: '未检测到可收藏的回答' };
    }
    const latest = turns[turns.length - 1];
    const entry = activeDocks.get(latest.containerEl) || null;
    return await handleSaveTurn(latest.containerEl, latest, 'qa', entry);
  }

  async function handleSaveConversation() {
    if (saveInFlight) {
      return { ok: false, error: '正在保存中，请稍候' };
    }
    if (adapter.isGenerating()) {
      NS.showToastMessage('AI 正在生成中，建议等待完成后再收藏整篇对话。', true);
      return { ok: false, error: '正在生成中' };
    }
    saveInFlight = true;
    try {
      const payload = await NS.captureFullConversation(adapter);
      const res = await sendMessageWithRetry({ type: MSG.SAVE_FAVORITE, payload }, 3, 35000);
      if (!res || !res.ok) {
        throw new Error((res && res.error) || '保存失败');
      }
      savedKeyMap[payload.sourceKey] = res.record.id;
      NS.showSavedToast({
        record: res.record,
        isUpdate: res.isUpdate,
        storageMode: res.storageMode,
        folderName: res.folderName,
        stagedNeedsAuth: res.stagedNeedsAuth,
        onUpdateMeta: updateMeta,
        onOpenLibrary: openLibrary
      });
      return { ok: true, record: res.record };
    } catch (err) {
      console.warn('[AI Chat Vault] Save conversation failed:', err);
      NS.showToastMessage(`收藏整篇对话失败：${err.message || err}`, true);
      return { ok: false, error: err.message };
    } finally {
      saveInFlight = false;
    }
  }

  function hasMeaningfulContent(turn) {
    if (!turn || !turn.containerEl || !turn.contentEl) return false;
    const textLen = (turn.contentEl.textContent || '').trim().length;
    if (textLen >= 2) return true;
    return Boolean(turn.contentEl.querySelector('img, svg, canvas, iframe, table, pre'));
  }

  /**
   * Verify that our dock is not merely connected to DOM, but genuinely rendered and visible!
   */
  function isNodeActuallyVisible(el) {
    if (!el || !el.isConnected) return false;
    try {
      const rect = el.getBoundingClientRect();
      if (rect.width < 32 || rect.height < 16) return false;
      let cur = el;
      let depth = 0;
      while (cur && cur !== document.body && cur !== document.documentElement && depth < 6) {
        const cs = getComputedStyle(cur);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        const op = parseFloat(cs.opacity);
        if (!Number.isNaN(op) && op < 0.25) return false;
        cur = cur.parentElement;
        depth++;
      }
      return true;
    } catch (_) {
      return el.isConnected;
    }
  }

  function isSafeVerticalParent(parentEl) {
    if (!parentEl || parentEl === document.body || parentEl === document.documentElement) return false;
    try {
      const cs = getComputedStyle(parentEl);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const op = parseFloat(cs.opacity);
      if (!Number.isNaN(op) && op < 0.25) return false;
      if (cs.display.includes('flex') && cs.flexDirection.startsWith('row') && cs.flexWrap === 'nowrap') {
        return false;
      }
      return true;
    } catch (_) {
      return true;
    }
  }

  /**
   * Ensure an actionBarEl is genuinely near the BOTTOM of the assistant's reply
   * (never an in-content table/code/chart toolbar thousands of pixels above the bottom!).
   */
  function isActionBarAtTurnBottom(turn) {
    if (!turn || !turn.actionBarEl || !turn.actionBarEl.isConnected) return false;
    if (!turn.contentEl || !turn.contentEl.isConnected) return true;
    try {
      const barRect = turn.actionBarEl.getBoundingClientRect();
      const contentRect = turn.contentEl.getBoundingClientRect();
      if (contentRect.height > 200 && barRect.height > 0 && barRect.top < contentRect.bottom - 160) {
        return false;
      }
      return true;
    } catch (_) {
      return true;
    }
  }

  /**
   * Mount our independent, always-visible dock outside React-controlled .turn-action-controls,
   * automatically falling back through candidate anchors until genuine screen visibility is confirmed.
   */
  function mountDockForTurn(turn, dock) {
    const tryMount = (fn, mode) => {
      try {
        fn();
        if (isNodeActuallyVisible(dock)) return mode;
      } catch (_) {}
      return null;
    };

    // Candidate 1: Directly after ChatGPT's native bottom actionBarEl (rejecting in-content toolbars!)
    if (isActionBarAtTurnBottom(turn)) {
      let anchor = turn.actionBarEl;
      let hops = 0;
      while (anchor && anchor.parentElement && hops < 3) {
        const parent = anchor.parentElement;
        if (parent === document.body || parent.tagName === 'MAIN') break;
        const parentCs = (() => {
          try { return getComputedStyle(parent); } catch (_) { return null; }
        })();
        const anchorCs = (() => {
          try { return getComputedStyle(anchor); } catch (_) { return null; }
        })();
        const parentIsRow = parentCs && parentCs.display.includes('flex') && parentCs.flexDirection.startsWith('row');
        const anchorIsFaded = anchorCs && parseFloat(anchorCs.opacity) < 0.25;
        if (parentIsRow || anchorIsFaded) {
          if (parent.querySelectorAll('[data-turn-transcript], article').length > 1) break;
          anchor = parent;
          hops++;
          continue;
        }
        break;
      }
      if (anchor && anchor.parentElement && isSafeVerticalParent(anchor.parentElement)) {
        const hit = tryMount(() => anchor.insertAdjacentElement('afterend', dock), 'after-actionbar');
        if (hit) return hit;
      }
    }

    // Candidate 2: Bottom of turn.containerEl (clean vertical append, safe with React)
    if (turn.containerEl && turn.containerEl.isConnected && isSafeVerticalParent(turn.containerEl)) {
      const hit = tryMount(() => turn.containerEl.appendChild(dock), 'container-end');
      if (hit) return hit;
    }

    // Candidate 3: Right after turn.contentEl
    if (turn.contentEl && turn.contentEl.isConnected && turn.contentEl.parentElement) {
      const hit = tryMount(() => turn.contentEl.insertAdjacentElement('afterend', dock), 'after-content');
      if (hit) return hit;
    }

    // Candidate 4: Right after turn.containerEl
    if (turn.containerEl && turn.containerEl.isConnected && turn.containerEl.parentElement) {
      const hit = tryMount(() => turn.containerEl.insertAdjacentElement('afterend', dock), 'after-container');
      if (hit) return hit;
    }

    // Final fallback: attach to containerEl even if offscreen/virtualized right now
    try {
      turn.containerEl.appendChild(dock);
    } catch (_) {}
    return 'container-fallback';
  }

  function cleanupOrphanedDocks() {
    for (const [containerEl, entry] of activeDocks.entries()) {
      if (!containerEl.isConnected) {
        try { entry.dock.remove(); } catch (_) {}
        activeDocks.delete(containerEl);
      }
    }
  }

  function injectButtons({ forceRemount = false } = {}) {
    cleanupOrphanedDocks();

    let turns = [];
    try {
      turns = adapter.getAssistantTurns() || [];
    } catch (err) {
      lastError = `getAssistantTurns: ${err?.message || err}`;
      console.warn('[AI Chat Vault] Turn scan error:', err);
      return lastScanStats;
    }

    const theme = adapter.detectTheme ? adapter.detectTheme() : 'light';
    let validTurns = 0;
    let mountedCount = 0;
    let visibleCount = 0;

    for (const turn of turns) {
      try {
        if (!hasMeaningfulContent(turn)) continue;
        validTurns++;

        const existing = activeDocks.get(turn.containerEl);
        if (existing && !forceRemount && isNodeActuallyVisible(existing.dock)) {
          existing.turnId = turn.turnId;
          if (existing.setTheme) existing.setTheme(theme);
          existing.setState(isTurnSaved(turn.turnId) ? 'saved' : 'idle');
          mountedCount++;
          visibleCount++;
          continue;
        }

        // Remove stale or hidden dock before re-mounting cleanly
        if (existing) {
          try { existing.dock.remove(); } catch (_) {}
          activeDocks.delete(turn.containerEl);
        }

        // Also clear any stray dock left directly inside this container from an older scan
        try {
          turn.containerEl.querySelectorAll(':scope > .ai-vault-turn-dock, :scope > .ai-vault-fallback-bar').forEach((n) => n.remove());
        } catch (_) {}

        const containerRef = turn.containerEl;
        const control = NS.createTurnButton({
          isSaved: isTurnSaved(turn.turnId),
          theme,
          onSaveQa: () => handleSaveTurn(containerRef, turn, 'qa', control),
          onSaveAnswer: () => handleSaveTurn(containerRef, turn, 'answer', control),
          onSaveConversation: () => handleSaveConversation(),
          onOpenLibrary: () => openLibrary()
        });

        const dock = document.createElement('div');
        dock.className = 'ai-vault-turn-dock';
        dock.setAttribute('data-ai-vault-ui', '1');
        dock.style.cssText = DOCK_INLINE_STYLE;
        dock.appendChild(control.host);

        const anchorMode = mountDockForTurn(turn, dock);
        activeDocks.set(turn.containerEl, {
          dock,
          host: control.host,
          setState: control.setState,
          setTheme: control.setTheme,
          turnId: turn.turnId,
          anchorMode
        });

        if (dock.isConnected) mountedCount++;
        if (isNodeActuallyVisible(dock)) visibleCount++;
      } catch (err) {
        lastError = `injectTurn: ${err?.message || err}`;
        console.warn('[AI Chat Vault] Inject turn failed:', err);
      }
    }

    lastScanStats = { turnCount: validTurns, mountedCount, visibleCount };
    return lastScanStats;
  }

  /**
   * Throttle + Trailing scanner: guarantees scans run at least every 600ms even during
   * high-frequency ChatGPT streaming, AND runs one final trailing scan after DOM settles.
   */
  const THROTTLE_MS = 600;
  let lastScanAt = 0;
  let trailingTimer = null;

  function runScanCycle() {
    lastScanAt = Date.now();
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      savedKeyMap = {};
      refreshSavedKeysAsync();
    }
    injectButtons();
  }

  function scheduleScan() {
    const now = Date.now();
    const elapsed = now - lastScanAt;
    if (elapsed >= THROTTLE_MS) {
      if (trailingTimer) {
        clearTimeout(trailingTimer);
        trailingTimer = null;
      }
      runScanCycle();
      // Schedule one trailing check for newly rendered action bars / post-hydration settle
      trailingTimer = setTimeout(() => {
        trailingTimer = null;
        runScanCycle();
      }, 450);
    } else if (!trailingTimer) {
      trailingTimer = setTimeout(() => {
        trailingTimer = null;
        runScanCycle();
      }, THROTTLE_MS - elapsed);
    }
  }

  function isVaultOnlyMutation(mutations) {
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      if (m.target && m.target.nodeType === 1 && m.target.closest && m.target.closest('[data-ai-vault-ui]')) {
        continue;
      }
      const nodes = [...(m.addedNodes || []), ...(m.removedNodes || [])];
      if (nodes.length === 0) return false;
      for (const n of nodes) {
        if (n.nodeType !== 1) return false;
        if (!n.hasAttribute('data-ai-vault-ui') && !(n.closest && n.closest('[data-ai-vault-ui]'))) {
          return false;
        }
      }
    }
    return true;
  }

  function buildDiagnostics() {
    const stats = injectButtons();
    const adapterDiag =
      typeof adapter.getDiagnostics === 'function'
        ? adapter.getDiagnostics()
        : {
            platform: adapter.id,
            urlPattern: location.pathname.replace(/[0-9a-f-]{12,}/gi, '<id>'),
            turnCount: stats.turnCount
          };

    const dockDetails = [];
    for (const entry of activeDocks.values()) {
      const rect = entry.dock.isConnected ? entry.dock.getBoundingClientRect() : null;
      dockDetails.push({
        anchorMode: entry.anchorMode,
        connected: entry.dock.isConnected,
        visible: isNodeActuallyVisible(entry.dock),
        rect: rect ? { w: Math.round(rect.width), h: Math.round(rect.height), top: Math.round(rect.top) } : null
      });
    }

    return {
      version: chrome?.runtime?.getManifest ? chrome.runtime.getManifest().version : 'unknown',
      timestamp: new Date().toISOString(),
      stats,
      lastError: lastError || null,
      adapter: adapterDiag,
      docks: dockDetails
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === MSG.GET_PAGE_STATUS) {
      const stats = injectButtons();
      sendResponse({
        ok: true,
        platform: adapter.id,
        platformName: adapter.name,
        title: adapter.getConversationTitle(),
        turnCount: stats.turnCount,
        mountedCount: stats.mountedCount,
        visibleCount: stats.visibleCount,
        lastError: lastError || ''
      });
      return true;
    }
    if (msg.type === MSG.RESCAN_PAGE) {
      refreshSavedKeysAsync();
      const stats = injectButtons({ forceRemount: true });
      sendResponse({
        ok: true,
        ...stats,
        lastError: lastError || ''
      });
      return true;
    }
    if (msg.type === MSG.GET_PAGE_DIAGNOSTICS) {
      sendResponse({
        ok: true,
        diagnostics: buildDiagnostics()
      });
      return true;
    }
    if (msg.type === MSG.CAPTURE_LATEST_TURN) {
      handleSaveLatestTurn().then((res) => sendResponse(res));
      return true;
    }
    if (msg.type === MSG.CAPTURE_CONVERSATION) {
      handleSaveConversation().then((res) => sendResponse(res));
      return true;
    }
  });

  function installHistoryHooks() {
    try {
      const wrapHistory = (method) => {
        const orig = history[method];
        if (typeof orig !== 'function') return;
        history[method] = function (...args) {
          const ret = orig.apply(this, args);
          setTimeout(scheduleScan, 150);
          return ret;
        };
      };
      wrapHistory('pushState');
      wrapHistory('replaceState');
      window.addEventListener('popstate', () => setTimeout(scheduleScan, 150));
    } catch (_) {}
  }

  function startObserver() {
    const target = document.body || document.documentElement;
    if (!target) {
      setTimeout(startObserver, 200);
      return;
    }
    const observer = new MutationObserver((mutations) => {
      if (isVaultOnlyMutation(mutations)) return;
      scheduleScan();
    });
    observer.observe(target, {
      childList: true,
      subtree: true
    });
  }

  // Synchronous, zero-blocking bootstrap: UI buttons NEVER wait for Native Host / IPC!
  (function init() {
    injectButtons();
    refreshSavedKeysAsync();
    installHistoryHooks();
    startObserver();

    // Early post-hydration retries for slow React SPA renders
    setTimeout(() => injectButtons(), 500);
    setTimeout(() => injectButtons(), 1500);

    // Lightweight heartbeat for virtualized scroll / SPA transitions
    setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        savedKeyMap = {};
        refreshSavedKeysAsync();
      }
      injectButtons();
    }, 2000);

    window.addEventListener('scroll', scheduleScan, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) scheduleScan();
    });
  })();
})();
