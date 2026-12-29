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
    if (
      btn.closest(
        'pre, code, table, figure, form, nav, aside, .katex, [data-mermaid-render-status], [data-ai-vault-ui], [data-transcript-key^="user-message-"], [class*="group/user-message"], [class*="table"]'
      )
    ) {
      return false;
    }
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
    // Explicitly reject in-content widget buttons (table copy, code copy, diagram copy, etc.)
    if (/table|表格|code|代码|image|图片|chart|图表|expand|展开|全屏|download|下载/.test(label)) {
      return false;
    }
    return /copy|复制|good response|bad response|满意|不错|赞|踩|read aloud|朗读|regenerate|重新生成|retry|重试/.test(label);
  }

  function isElementHidden(el, { checkVisibility = false } = {}) {
    if (!el) return true;
    if (el.hasAttribute('inert') || el.hidden) return true;
    if (el.closest('[inert], [hidden]')) return true;
    const inlineDisplay = ((el.style && el.style.display) || '').toLowerCase();
    if (inlineDisplay === 'none') return true;
    try {
      const cs = getComputedStyle(el);
      if (cs.display === 'none') return true;
      if (checkVisibility && cs.visibility === 'hidden') return true;
    } catch (_) {}
    return false;
  }

  function isUserActionBar(bar) {
    if (!bar) return true;
    const cls = typeof bar.className === 'string' ? bar.className : '';
    if (cls.includes('user-message')) return true;
    if (bar.closest('[data-transcript-key^="user-message-"], [class*="group/user-message"], [data-message-author-role="user"], [inert]')) {
      return true;
    }
    return false;
  }

  function findNativeActionBarIn(root) {
    if (!root) return null;
    if (root.matches && root.matches('.turn-action-controls')) {
      return !isUserActionBar(root) && !isElementHidden(root, { checkVisibility: true }) ? root : null;
    }
    const nativeBars = Array.from(root.querySelectorAll('.turn-action-controls')).filter(
      (bar) => !isUserActionBar(bar) && !isElementHidden(bar, { checkVisibility: true })
    );
    return nativeBars.length > 0 ? nativeBars[nativeBars.length - 1] : null;
  }

  function findActionBarIn(root) {
    if (!root) return null;

    // 1. Prefer explicit 2026 ChatGPT native assistant action bar class
    const nativeBar = findNativeActionBarIn(root);
    if (nativeBar) return nativeBar;

    // 2. Heuristic fallback: pick the LAST matching turn-level action button (bottom of turn, never top table!)
    const buttons = Array.from(root.querySelectorAll('button')).filter(isTurnActionButton);
    if (!buttons.length) return null;

    let cur = buttons[buttons.length - 1].parentElement;
    let best = cur;
    let steps = 0;
    while (cur && cur !== root && steps < 5) {
      const rect = cur.getBoundingClientRect();
      const btnCount = cur.querySelectorAll('button').length;
      const hasProse = Boolean(cur.querySelector('.markdown, .prose, [data-markdown-text-style], p, pre, table'));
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
   * Parse a 2026 ChatGPT [data-turn-transcript] container cleanly into separated:
   * - userContentEl (from [data-transcript-key^="user-message-"])
   * - contentEl / contentEls (from visible [data-transcript-key^="assistant-message-"])
   * - thinkingEl (from visible [data-transcript-key^="chatgpt-reasoning-group-"])
   * - actionBarEl (from assistant .turn-action-controls only)
   */
  function parseTranscriptTurn(transcriptEl, idx, isLast, generating) {
    const userBlock =
      transcriptEl.querySelector('[data-transcript-key^="user-message-"]') ||
      transcriptEl.querySelector('[data-message-author-role="user"]') ||
      transcriptEl.querySelector('[data-user-message-bubble="true"]');
    let userContentEl = null;
    if (userBlock && !isElementHidden(userBlock)) {
      userContentEl =
        userBlock.querySelector('[data-user-message-bubble="true"] .whitespace-pre-wrap') ||
        userBlock.querySelector('[data-user-message-bubble="true"]') ||
        userBlock.querySelector('.whitespace-pre-wrap') ||
        userBlock;
    }

    const isNonAssistantPart = (el) => {
      if (!el) return true;
      if (userBlock && (el === userBlock || userBlock.contains(el))) return true;
      if (el.closest('[data-transcript-key^="user-message-"], [class*="group/user-message"], [data-transcript-key^="chatgpt-reasoning-group-"], [data-ai-vault-ui]')) {
        return true;
      }
      return false;
    };

    // Tier 1: Explicit 2026 assistant-message transcript keys
    let contentEls = Array.from(
      transcriptEl.querySelectorAll('[data-transcript-key^="assistant-message-"]')
    ).filter((el) => !isElementHidden(el) && !(userBlock && userBlock.contains(el)));

    // Tier 2: Search unit keys / markdown-text-style / standard author role
    if (!contentEls.length) {
      contentEls = Array.from(
        transcriptEl.querySelectorAll(
          '[data-chatgpt-search-unit-key$=":assistant"], [data-markdown-text-style="assistant-message"], [data-message-author-role="assistant"], [data-author-role="assistant"]'
        )
      ).filter((el) => !isElementHidden(el) && !isNonAssistantPart(el));
      contentEls = dedupeOuterElements(contentEls);
    }

    // Tier 3: Per-turn fallback to markdown/prose blocks inside this transcript (excluding user/reasoning)
    if (!contentEls.length) {
      contentEls = Array.from(transcriptEl.querySelectorAll('.markdown, .prose')).filter(
        (el) => !isElementHidden(el) && !isNonAssistantPart(el) && !el.closest('button, nav, aside')
      );
      contentEls = dedupeOuterElements(contentEls);
    }

    // Tier 4: Per-turn fallback to any other non-user transcript key block (e.g. raw UUID keys)
    if (!contentEls.length) {
      contentEls = Array.from(transcriptEl.querySelectorAll('[data-transcript-key]')).filter((el) => {
        if (isElementHidden(el) || isNonAssistantPart(el)) return false;
        const key = (el.getAttribute('data-transcript-key') || '').toLowerCase();
        if (key.startsWith('user-message-') || key.startsWith('chatgpt-reasoning-group-')) return false;
        const hasBody = (el.textContent || '').trim().length >= 2 || Boolean(el.querySelector('img, svg, canvas, iframe, table, pre'));
        return hasBody;
      });
      contentEls = dedupeOuterElements(contentEls);
    }

    if (!contentEls.length) return null;

    const primaryContentEl = contentEls[contentEls.length - 1];

    // Optional visible reasoning / thinking block
    const reasoningBlocks = Array.from(
      transcriptEl.querySelectorAll('[data-transcript-key^="chatgpt-reasoning-group-"]')
    ).filter((el) => !isElementHidden(el));
    const thinkingEl = reasoningBlocks.length ? reasoningBlocks[0] : null;

    // Locate assistant bottom action bar:
    // Priority 1: Authoritative .turn-action-controls sibling AFTER transcriptEl (standard 2026 ChatGPT layout!)
    // Priority 2: Authoritative .turn-action-controls inside transcriptEl or single-turn parent
    // Priority 3: Heuristic button bar ONLY AFTER native checks fail (avoids table Copy buttons inside prose!)
    let actionBarEl = null;
    {
      let sib = transcriptEl.nextElementSibling;
      let hop = 0;
      while (sib && hop < 4) {
        if (sib.hasAttribute('data-turn-transcript') || sib.querySelector('[data-turn-transcript]')) break;
        const foundNative = findNativeActionBarIn(sib);
        if (foundNative) {
          actionBarEl = foundNative;
          break;
        }
        sib = sib.nextElementSibling;
        hop++;
      }
    }
    if (!actionBarEl) {
      actionBarEl = findNativeActionBarIn(primaryContentEl) || findNativeActionBarIn(transcriptEl);
    }
    if (!actionBarEl && transcriptEl.parentElement) {
      const p = transcriptEl.parentElement;
      if (p.querySelectorAll('[data-turn-transcript]').length === 1) {
        actionBarEl = findNativeActionBarIn(p);
      }
    }
    if (!actionBarEl) {
      // Heuristic fallback: check siblings after transcriptEl first, then transcriptEl itself
      let sib = transcriptEl.nextElementSibling;
      let hop = 0;
      while (sib && hop < 3) {
        if (sib.hasAttribute('data-turn-transcript') || sib.querySelector('[data-turn-transcript]')) break;
        const inside = findActionBarIn(sib);
        if (inside) {
          actionBarEl = inside;
          break;
        }
        sib = sib.nextElementSibling;
        hop++;
      }
    }
    if (!actionBarEl) {
      actionBarEl = findActionBarIn(transcriptEl);
    }

    // Derive a rock-solid stable turnId from ChatGPT's internal UUID search key
    const searchKeyNode =
      primaryContentEl.querySelector('[data-chatgpt-search-unit-key]') ||
      transcriptEl.querySelector('[data-chatgpt-search-unit-key]') ||
      transcriptEl.querySelector('[data-accepted-prompt-id]');
    const rawKey =
      (searchKeyNode && (searchKeyNode.getAttribute('data-accepted-prompt-id') || searchKeyNode.getAttribute('data-chatgpt-search-unit-key'))) ||
      '';
    const uuidMatch = rawKey.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    const turnId = uuidMatch
      ? `tr_${uuidMatch[0]}`
      : `tr_${idx}_${hashString(primaryContentEl.textContent)}`;

    const isStreaming = Boolean(
      transcriptEl.querySelector('.result-streaming') || (isLast && generating)
    );

    return {
      turnId,
      strategy: 'transcript',
      containerEl: transcriptEl,
      contentEl: primaryContentEl,
      contentEls,
      thinkingEl: thinkingEl && !primaryContentEl.contains(thinkingEl) ? thinkingEl : null,
      userContentEl,
      actionBarEl,
      isStreaming
    };
  }

  /**
   * 1. ChatGPT Adapter (chatgpt.com / chat.openai.com, including Projects & 2026 live transcript UI)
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
    resolveTurnFromContainer(containerEl) {
      if (!containerEl || !containerEl.isConnected) return null;
      const turns = this.getAssistantTurns();
      return (
        turns.find((t) => t.containerEl === containerEl) ||
        turns.find((t) => t.containerEl.contains(containerEl) || containerEl.contains(t.containerEl)) ||
        null
      );
    },
    getAssistantTurns() {
      const generating = this.isGenerating();
      const scanScope = (rootScope) => {
        if (!rootScope) return [];
        const collected = [];
        const overlapsCollected = (el) =>
          collected.some((t) => t.containerEl === el || t.containerEl.contains(el) || el.contains(t.contentEl));

        // Strategy 0 (Primary for 2026 ChatGPT): [data-turn-transcript] containers cleanly separate user & assistant!
        const transcriptNodes = dedupeOuterElements(
          Array.from(rootScope.querySelectorAll('[data-turn-transcript]')).filter((el) => !isInsideChromeUi(el))
        );
        if (transcriptNodes.length > 0) {
          for (let i = 0; i < transcriptNodes.length; i++) {
            const parsed = parseTranscriptTurn(transcriptNodes[i], i, i === transcriptNodes.length - 1, generating);
            if (parsed) collected.push(parsed);
          }
          // Supplement with any uncovered markdown/assistant blocks outside parsed transcripts
          const extraMds = dedupeOuterElements(
            Array.from(
              rootScope.querySelectorAll('.markdown, .prose, [data-markdown-text-style="assistant-message"]')
            ).filter(
              (el) =>
                !isInsideChromeUi(el) &&
                !isElementHidden(el) &&
                !el.closest('[data-transcript-key^="user-message-"], [class*="group/user-message"], [data-transcript-key^="chatgpt-reasoning-group-"]') &&
                !overlapsCollected(el)
            )
          );
          extraMds.forEach((mdEl, idx) => {
            let containerEl = mdEl.closest('[data-turn-transcript], article, [data-turn-id]') || mdEl.parentElement || mdEl;
            if (overlapsCollected(containerEl)) containerEl = mdEl.parentElement || mdEl;
            const actionBarEl = findActionBarIn(containerEl);
            collected.push({
              turnId: `extra_md_${idx}_${hashString(mdEl.textContent)}`,
              strategy: 'transcript+md',
              containerEl,
              contentEl: mdEl,
              contentEls: [mdEl],
              thinkingEl: null,
              userContentEl: null,
              actionBarEl,
              isStreaming: Boolean(mdEl.closest('.result-streaming'))
            });
          });
          if (collected.length > 0) return collected;
        }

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

          for (let i = 0; i < classified.length; i++) {
            if (classified[i].role !== 'assistant') continue;
            const art = classified[i].el;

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
              strategy: 'article',
              containerEl: art,
              contentEl,
              contentEls: [contentEl],
              thinkingEl: thinkingEl && !contentEl.contains(thinkingEl) ? thinkingEl : null,
              userContentEl,
              actionBarEl,
              isStreaming
            });
          }
          if (turns.length > 0) return turns;
        }

        // Strategy B: Anchor directly on .markdown / .prose / [data-markdown-text-style="assistant-message"]
        const mdBlocks = dedupeOuterElements(
          Array.from(
            rootScope.querySelectorAll('.markdown, .prose, [data-markdown-text-style="assistant-message"]')
          ).filter(
            (el) =>
              !isInsideChromeUi(el) &&
              !isElementHidden(el) &&
              !el.closest('[data-transcript-key^="user-message-"], [class*="group/user-message"], [data-transcript-key^="chatgpt-reasoning-group-"]')
          )
        );
        if (mdBlocks.length > 0) {
          return mdBlocks.map((mdEl, idx) => {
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
              strategy: 'markdown',
              containerEl,
              contentEl: mdEl,
              contentEls: [mdEl],
              thinkingEl: null,
              userContentEl,
              actionBarEl,
              isStreaming: Boolean(mdEl.closest('.result-streaming'))
            };
          });
        }

        // Strategy C: Fallback via visible assistant action bars (explicitly skipping user-message bars)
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
            let container = bar.parentElement;
            let steps = 0;
            while (container && container !== rootScope && steps < 8) {
              const otherBars = bars.filter((b) => b !== bar && container.contains(b));
              if (otherBars.length > 0) break;
              if ((container.textContent || '').trim().length > 20) {
                const p = container.parentElement;
                if (
                  p &&
                  p !== rootScope &&
                  !p.hasAttribute('data-turn-transcript') &&
                  bars.filter((b) => b !== bar && p.contains(b)).length === 0 &&
                  (p.textContent || '').trim().length <= (container.textContent || '').trim().length + 40
                ) {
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
              strategy: 'actionbar',
              containerEl: container,
              contentEl,
              contentEls: [contentEl],
              thinkingEl: null,
              userContentEl,
              actionBarEl: bar,
              isStreaming: false
            };
          })
          .filter(Boolean);
      };

      const mainEl = document.querySelector('main');
      const inMain = mainEl ? scanScope(mainEl) : [];
      if (inMain.length > 0) return inMain;
      return scanScope(document.body);
    },
    getDiagnostics() {
      const root = document.querySelector('main') || document.body;
      const turns = this.getAssistantTurns();
      return {
        platform: this.id,
        urlPattern: location.pathname.replace(/[0-9a-f-]{12,}/gi, '<id>'),
        hasMain: Boolean(document.querySelector('main')),
        counts: {
          transcript: root ? root.querySelectorAll('[data-turn-transcript]').length : 0,
          assistantKey: root ? root.querySelectorAll('[data-transcript-key^="assistant-message-"]').length : 0,
          article: root ? root.querySelectorAll('article').length : 0,
          markdown: root ? root.querySelectorAll('.markdown, .prose').length : 0,
          turnActionControls: root ? root.querySelectorAll('.turn-action-controls').length : 0
        },
        detectedTurns: turns.map((t) => ({
          strategy: t.strategy || 'unknown',
          hasUser: Boolean(t.userContentEl),
          hasActionBar: Boolean(t.actionBarEl),
          containerTag: t.containerEl ? t.containerEl.tagName : '',
          isStreaming: Boolean(t.isStreaming)
        }))
      };
    },
    getAllTurns() {
      const rootScope = document.querySelector('main') || document.body;
      if (!rootScope) return [];

      // Strategy 0: 2026 live transcript Q&A pairs
      const transcriptNodes = dedupeOuterElements(
        Array.from(rootScope.querySelectorAll('[data-turn-transcript]')).filter((el) => !isInsideChromeUi(el))
      );
      if (transcriptNodes.length > 0) {
        const out = [];
        for (let i = 0; i < transcriptNodes.length; i++) {
          const parsed = parseTranscriptTurn(transcriptNodes[i], i, false, false);
          if (!parsed) continue;
          if (parsed.userContentEl) {
            out.push({ role: 'user', contentEl: parsed.userContentEl, contentEls: [parsed.userContentEl], thinkingEl: null });
          }
          out.push({
            role: 'assistant',
            contentEl: parsed.contentEl,
            contentEls: parsed.contentEls,
            thinkingEl: parsed.thinkingEl
          });
        }
        if (out.length > 0) return out;
      }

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
              contentEls: [contentEl],
              thinkingEl: thinkingEl && contentEl && !contentEl.contains(thinkingEl) ? thinkingEl : null
            };
          })
          .filter(Boolean);
      }

      const items = [];
      const seen = new Set();
      for (const t of this.getAssistantTurns()) {
        if (t.userContentEl && !seen.has(t.userContentEl)) {
          seen.add(t.userContentEl);
          items.push({ role: 'user', contentEl: t.userContentEl, contentEls: [t.userContentEl], thinkingEl: null });
        }
        items.push({ role: 'assistant', contentEl: t.contentEl, contentEls: t.contentEls || [t.contentEl], thinkingEl: t.thinkingEl });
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
