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
  let saveInFlight = false;
  const injectedControls = new WeakMap(); // containerEl -> { host, setState, turnId }

  /**
   * Robust message sender with automatic retry for sleeping MV3 Service Workers.
   */
  async function sendMessageWithRetry(message, retries = 3) {
    let lastErr = null;
    for (let attempt = 1; attempt <= retries; attempt++) {
      try {
        if (!chrome?.runtime?.id) {
          throw new Error('EXTENSION_INVALIDATED');
        }
        const res = await chrome.runtime.sendMessage(message);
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

  async function refreshSavedKeys() {
    try {
      const prefix = `${adapter.id}:${adapter.getConversationId()}:`;
      const res = await sendMessageWithRetry({ type: MSG.GET_SAVED_KEYS, prefix }, 2);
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
    sendMessageWithRetry({ type: MSG.OPEN_LIBRARY, itemId: itemId || '' }, 2).catch(() => {});
  }

  async function updateMeta(id, patch) {
    try {
      await sendMessageWithRetry({ type: MSG.UPDATE_FAVORITE, id, patch }, 2);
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
    // Last resort: scan all turns and match by container containment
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
      return;
    }
    const turn = resolveFreshTurn(containerEl, fallbackTurn);
    if (!turn || !turn.contentEl) {
      NS.showToastMessage('未定位到当前回答节点，请稍微滚动或刷新页面后重试。', true);
      return;
    }
    if (turn.isStreaming) {
      NS.showToastMessage('AI 正在生成回答中，请等待输出完成后再收藏。', true);
      return;
    }

    saveInFlight = true;
    if (control) control.setState('saving');
    try {
      const payload = await NS.captureTurn(adapter, turn, mode);
      const res = await sendMessageWithRetry({ type: MSG.SAVE_FAVORITE, payload }, 3);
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
    } finally {
      saveInFlight = false;
    }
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
      const res = await sendMessageWithRetry({ type: MSG.SAVE_FAVORITE, payload }, 3);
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

  function injectButtons() {
    const turns = adapter.getAssistantTurns();
    for (const turn of turns) {
      if (!turn.containerEl || !turn.contentEl) continue;
      if ((turn.contentEl.textContent || '').trim().length < 2 && !turn.contentEl.querySelector('img, svg, canvas, iframe')) {
        continue;
      }

      const existing = injectedControls.get(turn.containerEl);
      if (existing && existing.host.isConnected) {
        existing.turnId = turn.turnId;
        existing.setState(isTurnSaved(turn.turnId) ? 'saved' : 'idle');
        continue;
      }

      const containerRef = turn.containerEl;
      const control = NS.createTurnButton({
        isSaved: isTurnSaved(turn.turnId),
        onSaveQa: () => handleSaveTurn(containerRef, turn, 'qa', control),
        onSaveAnswer: () => handleSaveTurn(containerRef, turn, 'answer', control),
        onSaveConversation: () => handleSaveConversation(),
        onOpenLibrary: () => openLibrary()
      });

      const barRect = turn.actionBarEl ? turn.actionBarEl.getBoundingClientRect() : null;
      if (turn.actionBarEl && turn.actionBarEl.isConnected && (!barRect || barRect.width >= 60)) {
        turn.actionBarEl.appendChild(control.host);
      } else {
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
    }, 320);
  }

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

    setInterval(() => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        refreshSavedKeys().then(injectButtons);
      } else {
        injectButtons();
      }
    }, 1500);

    window.addEventListener('scroll', scheduleScan, { passive: true, capture: true });
  })();
})();
