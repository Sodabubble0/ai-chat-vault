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
    GET_PAGE_STATUS: 'VAULT_GET_PAGE_STATUS'
  };

  let savedKeyMap = {};
  let lastUrl = location.href;
  const injectedControls = new WeakMap(); // containerEl -> { host, setState, turnId }

  async function refreshSavedKeys() {
    try {
      const prefix = `${adapter.id}:${adapter.getConversationId()}:`;
      const res = await chrome.runtime.sendMessage({
        type: MSG.GET_SAVED_KEYS,
        prefix
      });
      if (res && res.ok && res.keys) {
        savedKeyMap = res.keys;
      }
    } catch (_) {}
  }

  function isTurnSaved(turnId) {
    const convId = adapter.getConversationId();
    const qaKey = `${adapter.id}:${convId}:${turnId}:qa`;
    const ansKey = `${adapter.id}:${convId}:${turnId}:answer`;
    return Boolean(savedKeyMap[qaKey] || savedKeyMap[ansKey]);
  }

  function openLibrary(itemId) {
    chrome.runtime.sendMessage({ type: MSG.OPEN_LIBRARY, itemId: itemId || '' });
  }

  async function updateMeta(id, patch) {
    try {
      await chrome.runtime.sendMessage({ type: MSG.UPDATE_FAVORITE, id, patch });
    } catch (_) {}
  }

  async function handleSaveTurn(turn, mode, control) {
    if (turn.isStreaming) {
      NS.showToastMessage('AI 正在生成回答中，请等待输出完成后再收藏。', true);
      return;
    }
    if (control) control.setState('saving');
    try {
      const payload = await NS.captureTurn(adapter, turn, mode);
      const res = await chrome.runtime.sendMessage({
        type: MSG.SAVE_FAVORITE,
        payload
      });
      if (!res || !res.ok) {
        throw new Error((res && res.error) || '保存失败');
      }
      savedKeyMap[payload.sourceKey] = res.record.id;
      if (control) control.setState('saved');

      NS.showSavedToast({
        record: res.record,
        isUpdate: res.isUpdate,
        storageMode: res.storageMode,
        folderName: res.folderName,
        stagedNeedsAuth: res.stagedNeedsAuth,
        onUpdateMeta: updateMeta,
        onOpenLibrary: openLibrary
      });
    } catch (err) {
      console.warn('[AI Chat Vault] Save turn failed:', err);
      if (control) control.setState(isTurnSaved(turn.turnId) ? 'saved' : 'idle');
      NS.showToastMessage(`收藏失败：${err.message || '请刷新页面后重试'}`, true);
    }
  }

  async function handleSaveConversation() {
    if (adapter.isGenerating()) {
      NS.showToastMessage('AI 正在生成中，建议等待完成后再收藏整篇对话。', true);
      return { ok: false, error: '正在生成中' };
    }
    try {
      const payload = await NS.captureFullConversation(adapter);
      const res = await chrome.runtime.sendMessage({
        type: MSG.SAVE_FAVORITE,
        payload
      });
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
    }
  }

  function injectButtons() {
    const turns = adapter.getAssistantTurns();
    for (const turn of turns) {
      if (!turn.containerEl || !turn.contentEl) continue;
      // Skip empty placeholder turns
      if ((turn.contentEl.textContent || '').trim().length < 2 && !turn.contentEl.querySelector('img, svg, canvas')) {
        continue;
      }

      const existing = injectedControls.get(turn.containerEl);
      if (existing && existing.host.isConnected) {
        // Refresh saved badge state if needed
        existing.setState(isTurnSaved(turn.turnId) ? 'saved' : 'idle');
        continue;
      }

      const control = NS.createTurnButton({
        isSaved: isTurnSaved(turn.turnId),
        onSaveQa: () => handleSaveTurn(turn, 'qa', control),
        onSaveAnswer: () => handleSaveTurn(turn, 'answer', control),
        onSaveConversation: () => handleSaveConversation(),
        onOpenLibrary: () => openLibrary()
      });

      const barRect = turn.actionBarEl ? turn.actionBarEl.getBoundingClientRect() : null;
      if (turn.actionBarEl && turn.actionBarEl.isConnected && (!barRect || barRect.width >= 60)) {
        turn.actionBarEl.appendChild(control.host);
      } else {
        // Clean fallback bar right below assistant answer
        let fallbackBar = turn.containerEl.querySelector(':scope > .ai-vault-fallback-bar');
        if (!fallbackBar) {
          fallbackBar = document.createElement('div');
          fallbackBar.className = 'ai-vault-fallback-bar';
          fallbackBar.setAttribute('data-ai-vault-ui', '1');
          fallbackBar.style.cssText = 'display:flex;align-items:center;margin-top:8px;';
          turn.containerEl.appendChild(fallbackBar);
        }
        fallbackBar.appendChild(control.host);
      }

      injectedControls.set(turn.containerEl, {
        host: control.host,
        setState: control.setState,
        turnId: turn.turnId
      });
    }
  }

  let scanTimer = null;
  function scheduleScan() {
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(async () => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        await refreshSavedKeys();
      }
      injectButtons();
    }, 350);
  }

  // Listen to Popup commands (e.g. "收藏整篇对话" or status probe)
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === MSG.GET_PAGE_STATUS) {
      const turns = adapter.getAssistantTurns();
      sendResponse({
        ok: true,
        platform: adapter.id,
        platformName: adapter.name,
        title: adapter.getConversationTitle(),
        turnCount: turns.length
      });
      return true;
    }
    if (msg.type === MSG.CAPTURE_CONVERSATION) {
      handleSaveConversation().then((res) => sendResponse(res));
      return true;
    }
  });

  // Boot
  (async function init() {
    await refreshSavedKeys();
    injectButtons();

    const observer = new MutationObserver(() => {
      scheduleScan();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    // Periodic lightweight check for SPA navigations & virtualized scroll updates
    setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        refreshSavedKeys().then(injectButtons);
      } else {
        injectButtons();
      }
    }, 1500);

    // Also re-scan on scroll (ChatGPT long conversations may virtualize/lazy-mount turns)
    window.addEventListener('scroll', scheduleScan, { passive: true, capture: true });
  })();
})();
