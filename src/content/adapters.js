(function () {
  const NS = (window.__AI_VAULT__ = window.__AI_VAULT__ || {});

  function hashString(str) {
    let h = 5381;
    const s = String(str || '').slice(0, 400);
    for (let i = 0; i < s.length; i++) {
      h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    }
    return h.toString(36);
  }

  function detectDocumentTheme() {
    const html = document.documentElement;
    const body = document.body;
    if (
      html.classList.contains('dark') ||
      html.getAttribute('data-theme') === 'dark' ||
      html.getAttribute('data-color-mode') === 'dark' ||
      (body && (body.classList.contains('dark') || body.classList.contains('dark-theme')))
    ) {
      return 'dark';
    }
    try {
      const bg = getComputedStyle(body || html).backgroundColor;
      const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
      if (m) {
        const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
        return lum < 128 ? 'dark' : 'light';
      }
    } catch (_) {}
    return 'light';
  }

  function cleanTitle(raw, fallback) {
    const t = (raw || '')
      .replace(/\s*[-|–—]\s*(ChatGPT|DeepSeek|Claude|Gemini).*$/i, '')
      .replace(/^(ChatGPT|DeepSeek|Claude|Gemini)\s*[-|–—]?\s*/i, '')
      .trim();
    return t || fallback;
  }

  function isInsideChromeUi(el) {
    return Boolean(el.closest('nav, aside, form, header, [data-ai-vault-ui]'));
  }

  function isTurnActionButton(btn) {
    if (!btn || btn.tagName !== 'BUTTON') return false;
    if (btn.closest('pre, code, form, nav, aside, [data-ai-vault-ui]')) return false;
    const tid = (btn.getAttribute('data-testid') || '').toLowerCase();
    if (
      tid.includes('copy-turn') ||
      tid.includes('good-response') ||
      tid.includes('bad-response') ||
      tid.includes('voice-play') ||
      tid.includes('read-aloud') ||
      tid.includes('turn-action')
    ) {
      return true;
    }
    const label = (
      (btn.getAttribute('aria-label') || '') +
      ' ' +
      (btn.getAttribute('title') || '')
    ).toLowerCase();
    return /copy|复制|good response|bad response|满意|不错|赞|踩|read aloud|朗读|regenerate|重新生成|retry|重试/.test(label);
  }

  function findActionBarIn(root) {
    if (!root) return null;
    const buttons = Array.from(root.querySelectorAll('button')).filter(isTurnActionButton);
    if (!buttons.length) return null;

    // Pick the first action button and climb to the compact horizontal button-bar container
    let cur = buttons[0].parentElement;
    let best = cur;
    let steps = 0;
    while (cur && cur !== root && steps < 5) {
      const rect = cur.getBoundingClientRect();
      const btnCount = cur.querySelectorAll('button').length;
      const hasProse = Boolean(cur.querySelector('.markdown, .prose, p, pre, table'));
      if (!hasProse && btnCount >= 2 && rect.height > 0 && rect.height <= 80) {
        best = cur;
      }
      if (hasProse) break;
      cur = cur.parentElement;
      steps++;
    }
    return best;
  }

  function findContentNodeIn(turnEl, actionBarEl) {
    if (!turnEl) return null;

    // 1. Prefer the full assistant message wrapper so sibling blocks (multiple .markdown +
    //    interactive diagram/flowchart widgets/iframes/images) are ALL captured together.
    const assistantRoot =
      turnEl.querySelector('[data-message-author-role="assistant"]') ||
      turnEl.querySelector('[data-author-role="assistant"]');
    if (assistantRoot) {
      // Check if there are diagram iframes/widgets/canvas sitting as siblings outside assistantRoot inside turnEl
      const extraMediaInTurn = turnEl.querySelectorAll('iframe, canvas, svg');
      let hasExternalDiagram = false;
      for (const m of extraMediaInTurn) {
        if (assistantRoot.contains(m)) continue;
        if (actionBarEl && actionBarEl.contains(m)) continue;
        if (m.closest('button, [data-ai-vault-ui]')) continue;
        const r = m.getBoundingClientRect();
        if (r.width >= 80 && r.height >= 50) {
          hasExternalDiagram = true;
          break;
        }
      }
      if (!hasExternalDiagram) {
        return assistantRoot;
      }
      // Otherwise capture from turnEl (capture.js will strip actionBar / buttons cleanly)
      return turnEl;
    }

    // 2. If there are multiple .markdown/.prose blocks or an iframe/diagram alongside .markdown,
    //    return their common container (turnEl) rather than only the first .markdown!
    const mdBlocks = turnEl.querySelectorAll('.markdown, .prose');
    const iframes = turnEl.querySelectorAll('iframe');
    if (mdBlocks.length > 1 || iframes.length > 0) {
      return turnEl;
    }
    if (mdBlocks.length === 1) {
      // Also check if a large SVG/canvas diagram sits outside this single .markdown block
      const md = mdBlocks[0];
      const largeDiagrams = Array.from(turnEl.querySelectorAll('svg, canvas')).filter((el) => {
        if (md.contains(el)) return false;
        if (actionBarEl && actionBarEl.contains(el)) return false;
        if (el.closest('button, [data-ai-vault-ui]')) return false;
        const r = el.getBoundingClientRect();
        return r.width >= 80 && r.height >= 50;
      });
      return largeDiagrams.length > 0 ? turnEl : md;
    }

    // 3. Fallback: locate the sibling branch of actionBarEl that holds text/visual content
    if (actionBarEl) {
      let cur = actionBarEl;
      while (cur && cur.parentElement && cur.parentElement !== turnEl) {
        const parent = cur.parentElement;
        const siblings = Array.from(parent.children).filter(
          (ch) =>
            ch !== cur &&
            !ch.hasAttribute('data-ai-vault-ui') &&
            ((ch.textContent || '').trim().length > 0 || ch.querySelector('iframe, svg, canvas, img'))
        );
        if (siblings.length === 1) return siblings[0];
        if (siblings.length > 1) return parent;
        cur = parent;
      }
    }
    return turnEl;
  }

  function dedupeOuterElements(elements) {
    return elements.filter((el, i) => {
      for (let j = 0; j < elements.length; j++) {
        if (i !== j && elements[j].contains(el)) return false;
      }
      return true;
    });
  }

  function classifyChatGptTurn(el) {
    const dt = (el.getAttribute('data-turn') || '').toLowerCase();
    if (dt === 'user') return 'user';
    if (dt === 'assistant' || dt === 'model') return 'assistant';

    if (el.querySelector('[data-message-author-role="user"], [data-author-role="user"], [data-turn="user"]')) {
      return 'user';
    }
    if (el.querySelector('[data-message-author-role="assistant"], [data-author-role="assistant"], [data-turn="assistant"]')) {
      return 'assistant';
    }
    // Heuristic: assistant turns contain markdown/prose or response action bar
    if (el.querySelector('.markdown, .prose') || findActionBarIn(el)) {
      return 'assistant';
    }
    if ((el.textContent || '').trim().length > 0) {
      return 'user';
    }
    return 'unknown';
  }

  /**
   * 1. ChatGPT Adapter (chatgpt.com / chat.openai.com, including Projects & 2026 UI)
   */
  const chatgptAdapter = {
    id: 'chatgpt',
    name: 'ChatGPT',
    match: (host) => host === 'chatgpt.com' || host === 'chat.openai.com' || host.endsWith('.chatgpt.com'),
    getConversationId() {
      const m = location.pathname.match(/\/c\/([a-zA-Z0-9_-]+)/);
      if (m) return m[1];
      const g = location.pathname.match(/\/g\/([^/]+)/);
      if (g) return 'g_' + g[1];
      return 'page_' + hashString(location.pathname);
    },
    getConversationTitle() {
      return cleanTitle(document.title, 'ChatGPT 对话');
    },
    detectTheme: detectDocumentTheme,
    isGenerating() {
      return Boolean(
        document.querySelector('button[data-testid="stop-button"], button[aria-label="Stop streaming"], button[aria-label="停止生成"]') ||
        document.querySelector('.result-streaming')
      );
    },
    getAssistantTurns() {
      const rootScope = document.querySelector('main') || document.body;
      if (!rootScope) return [];

      // Strategy A: Standard turn wrappers (article / section / data-testid / data-turn / data-turn-id)
      const rawTurns = Array.from(
        rootScope.querySelectorAll(
          'article[data-testid^="conversation-turn-"], section[data-testid^="conversation-turn-"], [data-testid^="conversation-turn-"], [data-turn="assistant"], [data-turn="user"], [data-turn-id], article'
        )
      ).filter((el) => !isInsideChromeUi(el));

      const turnNodes = dedupeOuterElements(rawTurns);
      if (turnNodes.length > 0) {
        const classified = turnNodes.map((el) => ({ el, role: classifyChatGptTurn(el) }));
        const turns = [];
        const generating = this.isGenerating();

        for (let i = 0; i < classified.length; i++) {
          if (classified[i].role !== 'assistant') continue;
          const art = classified[i].el;

          // Find preceding user turn
          let userContentEl = null;
          for (let j = i - 1; j >= 0; j--) {
            if (classified[j].role === 'user') {
              const uEl = classified[j].el;
              userContentEl =
                uEl.querySelector('.whitespace-pre-wrap, [data-message-author-role="user"], [data-author-role="user"]') || uEl;
              break;
            }
          }

          const actionBarEl = findActionBarIn(art);
          const contentEl = findContentNodeIn(art, actionBarEl);
          if (!contentEl) continue;

          const thinkingEl =
            art.querySelector('[data-testid*="thought"], [class*="thinking-content"], details') || null;

          const msgNode = art.querySelector('[data-message-id]');
          const msgId =
            (msgNode && msgNode.getAttribute('data-message-id')) ||
            art.getAttribute('data-turn-id') ||
            art.getAttribute('data-testid') ||
            `turn_${i}_${hashString(contentEl.textContent)}`;

          const isLast = i === classified.length - 1;
          const isStreaming = Boolean(
            art.querySelector('.result-streaming') || (isLast && generating)
          );

          turns.push({
            turnId: msgId,
            containerEl: art,
            contentEl,
            thinkingEl: thinkingEl && !contentEl.contains(thinkingEl) ? thinkingEl : null,
            userContentEl,
            actionBarEl,
            isStreaming
          });
        }
        if (turns.length > 0) return turns;
      }

      // Strategy B: Anchor directly on .markdown / .prose blocks inside main
      const mdBlocks = dedupeOuterElements(
        Array.from(rootScope.querySelectorAll('.markdown, .prose')).filter((el) => !isInsideChromeUi(el))
      );
      if (mdBlocks.length > 0) {
        return mdBlocks.map((mdEl, idx) => {
          // Climb up to find enclosing turn box that includes the action bar (without swallowing sibling turns)
          let containerEl = mdEl.parentElement || mdEl;
          let actionBarEl = findActionBarIn(containerEl);
          let steps = 0;
          while (!actionBarEl && containerEl.parentElement && containerEl.parentElement !== rootScope && steps < 6) {
            const parent = containerEl.parentElement;
            const otherMds = mdBlocks.filter((m) => m !== mdEl && parent.contains(m));
            if (otherMds.length > 0) break;
            containerEl = parent;
            actionBarEl = findActionBarIn(containerEl);
            steps++;
          }

          let userContentEl = null;
          let prev = containerEl.previousElementSibling;
          let back = 0;
          while (prev && back < 3) {
            if (!prev.querySelector('.markdown, .prose') && (prev.textContent || '').trim().length > 0) {
              userContentEl = prev.querySelector('.whitespace-pre-wrap') || prev;
              break;
            }
            prev = prev.previousElementSibling;
            back++;
          }

          return {
            turnId: `md_${idx}_${hashString(mdEl.textContent)}`,
            containerEl,
            contentEl: mdEl,
            thinkingEl: null,
            userContentEl,
            actionBarEl,
            isStreaming: Boolean(mdEl.closest('.result-streaming'))
          };
        });
      }

      // Strategy C: Ultimate fallback — anchor on visible response action bars (copy/like/dislike/read buttons)
      const actionButtons = Array.from(rootScope.querySelectorAll('button')).filter(isTurnActionButton);
      const barSet = new Set();
      const bars = [];
      for (const btn of actionButtons) {
        const bar = findActionBarIn(btn.parentElement?.parentElement || btn.parentElement);
        if (bar && !barSet.has(bar)) {
          barSet.add(bar);
          bars.push(bar);
        }
      }

      return bars
        .map((bar, idx) => {
          // Climb up until container holds substantial answer text (but doesn't swallow another bar)
          let container = bar.parentElement;
          let steps = 0;
          while (container && container !== rootScope && steps < 8) {
            const otherBars = bars.filter((b) => b !== bar && container.contains(b));
            if (otherBars.length > 0) break;
            if ((container.textContent || '').trim().length > 20) {
              // Keep climbing one more level if parent still belongs solely to this turn
              const p = container.parentElement;
              if (p && p !== rootScope && bars.filter((b) => b !== bar && p.contains(b)).length === 0 && (p.textContent || '').trim().length <= (container.textContent || '').trim().length + 40) {
                container = p;
                steps++;
                continue;
              }
              break;
            }
            container = container.parentElement;
            steps++;
          }
          if (!container || container === rootScope) return null;
          const contentEl = findContentNodeIn(container, bar);
          let userContentEl = null;
          const prev = container.previousElementSibling;
          if (prev && !bars.some((b) => prev.contains(b)) && (prev.textContent || '').trim().length > 0) {
            userContentEl = prev;
          }
          return {
            turnId: `bar_${idx}_${hashString(contentEl.textContent)}`,
            containerEl: container,
            contentEl,
            thinkingEl: null,
            userContentEl,
            actionBarEl: bar,
            isStreaming: false
          };
        })
        .filter(Boolean);
    },
    getAllTurns() {
      const rootScope = document.querySelector('main') || document.body;
      if (!rootScope) return [];
      const rawTurns = Array.from(
        rootScope.querySelectorAll(
          'article[data-testid^="conversation-turn-"], section[data-testid^="conversation-turn-"], [data-testid^="conversation-turn-"], [data-turn="assistant"], [data-turn="user"], [data-turn-id], article'
        )
      ).filter((el) => !isInsideChromeUi(el));
      const turnNodes = dedupeOuterElements(rawTurns);
      if (turnNodes.length > 0) {
        return turnNodes
          .map((el) => {
            const role = classifyChatGptTurn(el);
            if (role === 'unknown') return null;
            const actionBarEl = role === 'assistant' ? findActionBarIn(el) : null;
            const contentEl =
              role === 'user'
                ? el.querySelector('.whitespace-pre-wrap, [data-message-author-role="user"]') || el
                : findContentNodeIn(el, actionBarEl);
            const thinkingEl =
              role === 'assistant'
                ? el.querySelector('[data-testid*="thought"], [class*="thinking-content"], details')
                : null;
            return {
              role,
              contentEl,
              thinkingEl: thinkingEl && contentEl && !contentEl.contains(thinkingEl) ? thinkingEl : null
            };
          })
          .filter(Boolean);
      }

      // Fallback from getAssistantTurns()
      const items = [];
      const seen = new Set();
      for (const t of this.getAssistantTurns()) {
        if (t.userContentEl && !seen.has(t.userContentEl)) {
          seen.add(t.userContentEl);
          items.push({ role: 'user', contentEl: t.userContentEl, thinkingEl: null });
        }
        items.push({ role: 'assistant', contentEl: t.contentEl, thinkingEl: t.thinkingEl });
      }
      return items;
    }
  };

  /**
   * 2. DeepSeek Adapter (chat.deepseek.com)
   */
  const deepseekAdapter = {
    id: 'deepseek',
    name: 'DeepSeek',
    match: (host) => host === 'chat.deepseek.com' || host.endsWith('.deepseek.com'),
    getConversationId() {
      const m = location.pathname.match(/\/s\/([a-zA-Z0-9_-]+)/);
      return m ? m[1] : 'ds_' + hashString(location.pathname);
    },
    getConversationTitle() {
      return cleanTitle(document.title, 'DeepSeek 对话');
    },
    detectTheme: detectDocumentTheme,
    isGenerating() {
      return Boolean(document.querySelector('[class*="stop-btn"], button[aria-label*="Stop"], button[aria-label*="停止"]'));
    },
    getAssistantTurns() {
      const turns = [];
      const markdowns = Array.from(document.querySelectorAll('.ds-markdown')).filter(
        (el) => !el.closest('.ds-think-content')
      );
      markdowns.forEach((mdEl, idx) => {
        // Walk up to message turn container
        let container = mdEl.parentElement;
        while (container && container.parentElement && container.parentElement.children.length < 2) {
          container = container.parentElement;
        }
        const turnBox = container || mdEl;
        const thinkingEl = turnBox.querySelector('.ds-think-content, [class*="think-content"]') || null;

        // Look backwards in sibling list for preceding user prompt
        let userContentEl = null;
        let prev = turnBox.previousElementSibling;
        let steps = 0;
        while (prev && steps < 4) {
          if (!prev.querySelector('.ds-markdown') && (prev.textContent || '').trim().length > 0) {
            userContentEl = prev;
            break;
          }
          prev = prev.previousElementSibling;
          steps++;
        }

        const turnId = `ds_${idx}_${hashString(mdEl.textContent)}`;
        turns.push({
          turnId,
          containerEl: turnBox,
          contentEl: mdEl,
          thinkingEl,
          userContentEl,
          actionBarEl: null,
          isStreaming: false
        });
      });
      return turns;
    },
    getAllTurns() {
      const items = [];
      const turns = this.getAssistantTurns();
      const seen = new Set();
      for (const t of turns) {
        if (t.userContentEl && !seen.has(t.userContentEl)) {
          seen.add(t.userContentEl);
          items.push({ role: 'user', contentEl: t.userContentEl, thinkingEl: null });
        }
        items.push({ role: 'assistant', contentEl: t.contentEl, thinkingEl: t.thinkingEl });
      }
      return items;
    }
  };

  /**
   * 3. Claude Adapter (claude.ai)
   */
  const claudeAdapter = {
    id: 'claude',
    name: 'Claude',
    match: (host) => host === 'claude.ai' || host.endsWith('.claude.ai'),
    getConversationId() {
      const m = location.pathname.match(/\/chat\/([a-zA-Z0-9_-]+)/);
      return m ? m[1] : 'cl_' + hashString(location.pathname);
    },
    getConversationTitle() {
      return cleanTitle(document.title, 'Claude 对话');
    },
    detectTheme: detectDocumentTheme,
    isGenerating() {
      return Boolean(document.querySelector('[data-is-streaming="true"], button[aria-label="Stop response"]'));
    },
    getAssistantTurns() {
      const turns = [];
      const assistantEls = Array.from(
        document.querySelectorAll('.font-claude-message, [data-testid="assistant-message"], .font-claude-response')
      );
      const userEls = Array.from(document.querySelectorAll('[data-testid="user-message"]'));

      assistantEls.forEach((el, idx) => {
        const container = el.closest('[data-test-render-count], [data-is-streaming]') || el.parentElement || el;
        // Find closest preceding user message in DOM order
        let userContentEl = null;
        for (let i = userEls.length - 1; i >= 0; i--) {
          const rel = userEls[i].compareDocumentPosition(el);
          if (rel & Node.DOCUMENT_POSITION_FOLLOWING) {
            userContentEl = userEls[i];
            break;
          }
        }
        const turnId = `cl_${idx}_${hashString(el.textContent)}`;
        const isStreaming = Boolean(
          container.getAttribute('data-is-streaming') === 'true' ||
          el.closest('[data-is-streaming="true"]')
        );
        turns.push({
          turnId,
          containerEl: container,
          contentEl: el,
          thinkingEl: null,
          userContentEl,
          actionBarEl: null,
          isStreaming
        });
      });
      return turns;
    },
    getAllTurns() {
      const all = Array.from(
        document.querySelectorAll('[data-testid="user-message"], .font-claude-message, [data-testid="assistant-message"], .font-claude-response')
      );
      return all.map((el) => ({
        role: el.matches('[data-testid="user-message"]') ? 'user' : 'assistant',
        contentEl: el,
        thinkingEl: null
      }));
    }
  };

  /**
   * 4. Gemini Adapter (gemini.google.com)
   */
  const geminiAdapter = {
    id: 'gemini',
    name: 'Gemini',
    match: (host) => host === 'gemini.google.com',
    getConversationId() {
      const m = location.pathname.match(/\/app\/([a-zA-Z0-9_-]+)/);
      return m ? m[1] : 'gm_' + hashString(location.pathname);
    },
    getConversationTitle() {
      return cleanTitle(document.title, 'Gemini 对话');
    },
    detectTheme: detectDocumentTheme,
    isGenerating() {
      return Boolean(document.querySelector('button[aria-label*="Stop"], button[aria-label*="停止"]'));
    },
    getAssistantTurns() {
      const turns = [];
      const responses = Array.from(document.querySelectorAll('model-response, .response-container'));
      responses.forEach((respEl, idx) => {
        const contentEl =
          respEl.querySelector('message-content .markdown, .model-response-text, message-content') || respEl;
        let userContentEl = null;
        const turnContainer = respEl.closest('.conversation-container') || respEl.parentElement;
        if (turnContainer) {
          userContentEl = turnContainer.querySelector('user-query .query-text, user-query');
        }
        const turnId = `gm_${idx}_${hashString(contentEl.textContent)}`;
        turns.push({
          turnId,
          containerEl: respEl,
          contentEl,
          thinkingEl: respEl.querySelector('model-thoughts, .thoughts-content') || null,
          userContentEl,
          actionBarEl: null,
          isStreaming: false
        });
      });
      return turns;
    },
    getAllTurns() {
      const nodes = Array.from(document.querySelectorAll('user-query, model-response'));
      return nodes.map((el) => {
        const isUser = el.tagName.toLowerCase() === 'user-query';
        return {
          role: isUser ? 'user' : 'assistant',
          contentEl: isUser
            ? el.querySelector('.query-text') || el
            : el.querySelector('message-content .markdown, .model-response-text, message-content') || el,
          thinkingEl: isUser ? null : el.querySelector('model-thoughts, .thoughts-content')
        };
      });
    }
  };

  const ADAPTERS = [chatgptAdapter, deepseekAdapter, claudeAdapter, geminiAdapter];

  NS.getAdapter = function () {
    const host = location.hostname;
    return ADAPTERS.find((a) => a.match(host)) || null;
  };

  NS.registerAdapter = function (adapter) {
    ADAPTERS.unshift(adapter);
  };
})();
