(function () {
  const NS = (window.__AI_VAULT__ = window.__AI_VAULT__ || {});

  const FETCH_IMAGE_MSG = 'VAULT_FETCH_IMAGE_DATA_URL';
  const CAPTURE_TAB_MSG = 'VAULT_CAPTURE_VISIBLE_TAB';

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function withTimeout(promise, ms, fallbackVal) {
    return new Promise((resolve) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(fallbackVal);
        }
      }, ms);
      Promise.resolve(promise)
        .then((val) => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(val);
          }
        })
        .catch(() => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(fallbackVal);
          }
        });
    });
  }

  function nextFrame() {
    return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }

  function findScrollParent(el) {
    let cur = el ? el.parentElement : null;
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const cs = getComputedStyle(cur);
      if (/(auto|scroll)/.test(cs.overflowY) && cur.scrollHeight > cur.clientHeight + 20) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return document.scrollingElement || document.documentElement;
  }

  function loadImageFromDataUrl(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = dataUrl;
    });
  }

  /**
   * Ask a child iframe running frame-bridge.js to return its vector SVG / Canvas / self-contained srcdoc.
   */
  function requestIframeViaPostMessage(iframeEl, timeoutMs = 800) {
    return new Promise((resolve) => {
      if (!iframeEl || !iframeEl.contentWindow) {
        resolve(null);
        return;
      }
      const reqId = `vault_fr_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('message', onMsg);
        clearTimeout(timer);
        resolve(val);
      };
      const onMsg = (event) => {
        const d = event.data;
        if (!d || d.type !== 'AI_VAULT_CAPTURE_FRAME_RESULT' || d.reqId !== reqId) return;
        done(d.ok ? d.result : null);
      };
      const timer = setTimeout(() => done(null), timeoutMs);
      window.addEventListener('message', onMsg);
      try {
        iframeEl.contentWindow.postMessage({ type: 'AI_VAULT_CAPTURE_FRAME', reqId }, '*');
      } catch (_) {
        done(null);
      }
    });
  }

  /**
   * Level 3 ultimate fallback: capture a cross-origin isolated iframe visually via captureVisibleTab,
   * supporting multi-slice scrolling & stitching for tall vertical flowcharts!
   */
  async function captureElementByScreenshot(liveEl) {
    const rect0 = liveEl.getBoundingClientRect();
    const totalW = Math.round(rect0.width);
    const totalH = Math.round(rect0.height);
    if (totalW < 40 || totalH < 40) return null;

    const dpr = window.devicePixelRatio || 1;
    const scrollParent = findScrollParent(liveEl);
    const origScrollTop = scrollParent.scrollTop;

    // Safe viewport window avoiding ChatGPT's sticky top bar (~68px) and bottom composer (~150px)
    const vpH = window.innerHeight;
    const safeTop = Math.min(72, Math.floor(vpH * 0.12));
    const safeBottom = Math.max(safeTop + 180, vpH - 165);
    const sliceMaxH = safeBottom - safeTop;

    const outCanvas = document.createElement('canvas');
    outCanvas.width = Math.round(totalW * dpr);
    outCanvas.height = Math.round(totalH * dpr);
    const ctx = outCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);

    // Temporarily hide our own floating UI during capture
    const hiddenUi = [];
    document.querySelectorAll('[data-ai-vault-ui]').forEach((el) => {
      hiddenUi.push([el, el.style.visibility]);
      el.style.visibility = 'hidden';
    });

    try {
      let capturedY = 0;
      let guard = 0;
      let lastCapTs = 0;
      while (capturedY < totalH - 2 && guard < 14) {
        guard++;
        const curRect = liveEl.getBoundingClientRect();
        // Desired scroll adjustment so `capturedY` inside liveEl lands at `safeTop`
        const targetTopInVp = curRect.top + capturedY;
        const delta = targetTopInVp - safeTop;
        if (Math.abs(delta) > 2) {
          scrollParent.scrollTop += delta;
          await nextFrame();
          await sleep(160);
        } else {
          await nextFrame();
          await sleep(80);
        }

        // Respect Chrome's MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND (2/sec)
        const elapsed = Date.now() - lastCapTs;
        if (lastCapTs > 0 && elapsed < 560) {
          await sleep(560 - elapsed);
        }

        const r = liveEl.getBoundingClientRect();
        const visTop = Math.max(r.top, 0);
        const visBottom = Math.min(r.bottom, safeBottom);
        const visLeft = Math.max(r.left, 0);
        const visRight = Math.min(r.right, window.innerWidth);

        if (visBottom <= visTop + 8 || visRight <= visLeft + 8) break;

        lastCapTs = Date.now();
        const resp = await chrome.runtime.sendMessage({ type: CAPTURE_TAB_MSG });
        if (!resp || !resp.ok || !resp.dataUrl) {
          console.warn('[AI Chat Vault] captureVisibleTab failed:', resp && resp.error);
          break;
        }

        const vpImg = await loadImageFromDataUrl(resp.dataUrl);
        const scaleX = vpImg.naturalWidth / window.innerWidth;
        const scaleY = vpImg.naturalHeight / window.innerHeight;

        const srcX = Math.max(0, Math.round(visLeft * scaleX));
        const srcY = Math.max(0, Math.round(visTop * scaleY));
        const srcW = Math.min(vpImg.naturalWidth - srcX, Math.round((visRight - visLeft) * scaleX));
        const srcH = Math.min(vpImg.naturalHeight - srcY, Math.round((visBottom - visTop) * scaleY));

        const destX = Math.round((visLeft - r.left) * dpr);
        const destY = Math.round((visTop - r.top) * dpr);
        const destW = Math.round((visRight - visLeft) * dpr);
        const destH = Math.round((visBottom - visTop) * dpr);

        if (srcW > 0 && srcH > 0 && destW > 0 && destH > 0) {
          ctx.drawImage(vpImg, srcX, srcY, srcW, srcH, destX, destY, destW, destH);
        }

        const coveredEnd = Math.round(visBottom - r.top);
        if (coveredEnd <= capturedY + 4) {
          capturedY += Math.max(100, sliceMaxH - 20);
        } else {
          capturedY = coveredEnd;
        }
      }
      return { dataUrl: outCanvas.toDataURL('image/png'), width: totalW, height: totalH };
    } catch (_) {
      return null;
    } finally {
      scrollParent.scrollTop = origScrollTop;
      hiddenUi.forEach(([el, prev]) => {
        el.style.visibility = prev;
      });
    }
  }

  /**
   * 3-tier high-fidelity capture for embedded <iframe> diagrams/widgets:
   *  Tier 1: Same-origin iframe.contentDocument direct SVG/Canvas extraction
   *  Tier 2: Cross-origin frame-bridge.js postMessage (vector SVG / Canvas / self-contained srcdoc)
   *  Tier 3: Existing srcdoc preservation OR multi-slice high-DPI screenshot stitching
   */
  async function captureIframeWidget(liveIframe, pageTheme) {
    const rect = liveIframe.getBoundingClientRect();
    const info = {
      src: (liveIframe.getAttribute('src') || '').slice(0, 120),
      hasSrcdoc: Boolean(liveIframe.getAttribute('srcdoc')),
      sandbox: liveIframe.getAttribute('sandbox') || '',
      w: Math.round(rect.width),
      h: Math.round(rect.height)
    };
    if (rect.width < 60 || rect.height < 40) return null;

    // Tier 1: Direct same-origin contentDocument
    try {
      const doc = liveIframe.contentDocument;
      if (doc && doc.body) {
        const svgs = Array.from(doc.body.querySelectorAll('svg')).filter((s) => {
          const r = s.getBoundingClientRect();
          return r.width >= 80 && r.height >= 50;
        });
        const nonSvgText = (() => {
          const tmp = doc.body.cloneNode(true);
          tmp.querySelectorAll('svg, script, style, button').forEach((e) => e.remove());
          return (tmp.textContent || '').trim();
        })();
        if (svgs.length === 1 && nonSvgText.length < 30) {
          const cloneSvg = svgs[0].cloneNode(true);
          preserveSvgStyles(svgs[0], cloneSvg);
          console.info('[AI Chat Vault] Iframe captured via Tier 1 (same-origin SVG):', info);
          return { kind: 'svg', svgHtml: cloneSvg.outerHTML, theme: pageTheme };
        }
      }
    } catch (_) {
      // Cross-origin iframe -> proceed to Tier 2
    }

    // Tier 2: Ask frame-bridge.js inside the iframe (supports double/nested sandbox iframes!)
    const frameRes = await requestIframeViaPostMessage(liveIframe, 1600);
    if (frameRes) {
      console.info('[AI Chat Vault] Iframe captured via Tier 2 (recursive frame-bridge):', frameRes.kind, info);
      return frameRes;
    }

    // Tier 3a: Preserve static srcdoc ONLY if it does NOT rely on <script> to render dynamically
    const rawSrcdoc = liveIframe.getAttribute('srcdoc');
    if (rawSrcdoc && rawSrcdoc.trim().length > 40 && !/<script\b/i.test(rawSrcdoc)) {
      console.info('[AI Chat Vault] Iframe captured via Tier 3a (static srcdoc):', info);
      return {
        kind: 'srcdoc',
        srcdoc: rawSrcdoc,
        height: Math.max(Math.round(rect.height), 180)
      };
    }

    // Tier 3b: Visual multi-slice retina screenshot stitching
    const shot = await captureElementByScreenshot(liveIframe);
    if (shot && shot.dataUrl) {
      console.info('[AI Chat Vault] Iframe captured via Tier 3b (multi-slice screenshot):', info);
      return {
        kind: 'image',
        dataUrl: shot.dataUrl,
        width: shot.width,
        height: shot.height
      };
    }

    console.warn('[AI Chat Vault] Failed to capture iframe:', info);
    return null;
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Convert an external/signed image URL to a permanent Base64 Data URI.
   * Strategy:
   *  1) Same-origin/credentialed fetch inside page context
   *  2) Canvas draw from already-loaded <img> element
   *  3) Background Service Worker fetch (bypasses CORS via host_permissions)
   */
  function isTinyFavicon(liveImg, rawUrl) {
    if (!rawUrl) return false;
    if (/favicon|gstatic\.com\/favicon|\/s2\/favicons/i.test(rawUrl)) return true;
    if (liveImg) {
      const rect = liveImg.getBoundingClientRect();
      const w = rect.width || liveImg.naturalWidth || 0;
      const h = rect.height || liveImg.naturalHeight || 0;
      if (w > 0 && h > 0 && w <= 24 && h <= 24) return true;
    }
    return false;
  }

  async function imageToDataUrl(liveImg, rawUrl) {
    if (!rawUrl || rawUrl.startsWith('data:')) return rawUrl;
    // Skip tiny website favicons (e.g. citation badges from t0.gstatic.com) to avoid CORS noise
    if (isTinyFavicon(liveImg, rawUrl)) return rawUrl;

    return await withTimeout(
      (async () => {
        // 1. Page context fetch (works great for same-origin signed endpoints with cookies)
        try {
          const resp = await fetch(rawUrl, { credentials: 'include' });
          if (resp.ok) {
            const blob = await resp.blob();
            if (blob && blob.size > 0 && blob.type.startsWith('image/')) {
              return await blobToDataUrl(blob);
            }
          }
        } catch (_) {}

        // 2. Canvas draw fallback if image is already loaded and CORS-clean
        if (liveImg && liveImg.complete && liveImg.naturalWidth > 0) {
          try {
            const c = document.createElement('canvas');
            c.width = liveImg.naturalWidth;
            c.height = liveImg.naturalHeight;
            const ctx = c.getContext('2d');
            ctx.drawImage(liveImg, 0, 0);
            return c.toDataURL('image/png');
          } catch (_) {}
        }

        // 3. Delegate to background service worker
        try {
          const res = await chrome.runtime.sendMessage({
            type: FETCH_IMAGE_MSG,
            url: rawUrl
          });
          if (res && res.ok && res.dataUrl) {
            return res.dataUrl;
          }
        } catch (_) {}

        return rawUrl;
      })(),
      4000,
      rawUrl
    );
  }

  function isDiagramSvg(liveSvg) {
    if (!liveSvg) return false;
    if (liveSvg.closest('.katex')) return false; // KaTeX internal accent/sqrt SVG
    const rect = liveSvg.getBoundingClientRect();
    const w = rect.width || parseFloat(liveSvg.getAttribute('width')) || 0;
    const h = rect.height || parseFloat(liveSvg.getAttribute('height')) || 0;
    if (w >= 90 || h >= 70) return true;
    if (liveSvg.querySelector('foreignObject, text, tspan')) return true;
    if (liveSvg.classList.contains('flowchart') || liveSvg.id.startsWith('mermaid')) return true;
    const shapeCount = liveSvg.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line').length;
    return shapeCount >= 6 && (w >= 48 || h >= 48);
  }

  function getLuminanceFromBg(el) {
    let cur = el;
    while (cur && cur !== document.documentElement) {
      try {
        const bg = getComputedStyle(cur).backgroundColor;
        const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        if (m) {
          const alpha = m[4] === undefined ? 1 : parseFloat(m[4]);
          if (alpha > 0.15) {
            return 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
          }
        }
      } catch (_) {}
      cur = cur.parentElement;
    }
    return null;
  }

  /**
   * Inline computed visual styles from live SVG onto cloned SVG so diagrams/flowcharts
   * keep exact colors, strokes, and text rendering offline.
   */
  function preserveSvgStyles(liveSvg, clonedSvg) {
    const rect = liveSvg.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);

    if (!clonedSvg.getAttribute('xmlns')) {
      clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    if (!clonedSvg.getAttribute('viewBox') && w > 0 && h > 0) {
      clonedSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    }
    if (w > 0 && !clonedSvg.getAttribute('width')) {
      clonedSvg.setAttribute('width', String(w));
    }
    if (h > 0 && !clonedSvg.getAttribute('height')) {
      clonedSvg.setAttribute('height', String(h));
    }

    const svgStyle = getComputedStyle(liveSvg);
    if (svgStyle.color) clonedSvg.style.color = svgStyle.color;
    if (svgStyle.fontFamily) clonedSvg.style.fontFamily = svgStyle.fontFamily;

    // If this SVG already bundles its own <style> block (like ChatGPT's native Mermaid SVG),
    // only inline minimal computed colors where CSS variables might be referenced, keeping DOM compact & crisp.
    const hasEmbeddedStyle = Boolean(liveSvg.querySelector('style'));

    const liveNodes = liveSvg.querySelectorAll('*');
    const cloneNodes = clonedSvg.querySelectorAll('*');
    const len = Math.min(liveNodes.length, cloneNodes.length);

    for (let i = 0; i < len; i++) {
      const ln = liveNodes[i];
      const cn = cloneNodes[i];
      const tag = ln.tagName.toLowerCase();
      if (tag === 'style' || tag === 'defs' || tag === 'clippath' || tag === 'marker') continue;

      const cs = getComputedStyle(ln);
      if (
        tag === 'path' ||
        tag === 'rect' ||
        tag === 'circle' ||
        tag === 'ellipse' ||
        tag === 'polygon' ||
        tag === 'polyline' ||
        tag === 'line' ||
        tag === 'text' ||
        tag === 'tspan'
      ) {
        if (cs.fill && cs.fill !== 'none') cn.style.fill = cs.fill;
        if (cs.stroke && cs.stroke !== 'none') {
          cn.style.stroke = cs.stroke;
          if (cs.strokeWidth && cs.strokeWidth !== '1px') cn.style.strokeWidth = cs.strokeWidth;
        }
        if (tag === 'text' || tag === 'tspan') {
          if (cs.fontSize) cn.style.fontSize = cs.fontSize;
          if (cs.fontWeight && cs.fontWeight !== '400') cn.style.fontWeight = cs.fontWeight;
        }
        if (!hasEmbeddedStyle && cs.opacity && cs.opacity !== '1') {
          cn.style.opacity = cs.opacity;
        }
      } else if (ln.closest('foreignObject')) {
        if (cs.color) cn.style.color = cs.color;
        if (cs.fontSize) cn.style.fontSize = cs.fontSize;
        if (cs.fontWeight && cs.fontWeight !== '400') cn.style.fontWeight = cs.fontWeight;
        if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') {
          cn.style.backgroundColor = cs.backgroundColor;
        }
      }
    }
  }

  /**
   * Detect code language from a <pre> block on ChatGPT / DeepSeek / Claude / Gemini
   */
  function detectCodeLanguage(preEl) {
    const codeEl = preEl.querySelector('code');
    if (codeEl) {
      const cls = codeEl.className || '';
      const m = cls.match(/(?:language-|lang-)([a-zA-Z0-9_+#.-]+)/);
      if (m) return m[1];
    }
    // ChatGPT puts language name in a header div inside <pre>
    const headerSpan = preEl.querySelector(':scope > div > div:first-child, .code-block-header, [class*="lang"]');
    if (headerSpan) {
      const txt = (headerSpan.textContent || '').trim().split(/\s+/)[0];
      if (txt && txt.length <= 20 && !/copy|复制|edit|编辑|run|运行/i.test(txt)) {
        return txt;
      }
    }
    return 'text';
  }

  /**
   * Convert a cleaned DOM subtree into decent Markdown (preserving LaTeX & code blocks)
   */
  function domToMarkdown(root) {
    function walk(node) {
      if (!node) return '';
      if (node.nodeType === Node.TEXT_NODE) {
        return node.nodeValue || '';
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return '';

      const tag = node.tagName.toLowerCase();
      if (node.classList.contains('katex-display')) {
        const tex = node.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
        return tex ? `\n\n$$\n${tex}\n$$\n\n` : node.textContent || '';
      }
      if (node.classList.contains('katex')) {
        const tex = node.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
        return tex ? `$${tex}$` : node.textContent || '';
      }
      if (node.classList.contains('vault-code-block')) {
        const lang = node.querySelector('.vault-code-lang')?.textContent?.trim() || '';
        const code = node.querySelector('pre code, pre')?.textContent || '';
        const fenceLang = !lang || lang === 'text' || lang === 'plaintext' || lang === '纯文本' ? '' : lang;
        return `\n\`\`\`${fenceLang}\n${code.replace(/\n$/, '')}\n\`\`\`\n\n`;
      }
      if (node.getAttribute && node.getAttribute('data-markdown-copy') === 'code-block') {
        const lang = (node.getAttribute('data-language') || '').trim();
        const code = node.querySelector('code')?.textContent || node.textContent || '';
        const fenceLang = !lang || lang === 'text' || lang === 'plaintext' ? '' : lang;
        return `\n\`\`\`${fenceLang}\n${code.replace(/\n$/, '')}\n\`\`\`\n\n`;
      }
      if (node.getAttribute && node.getAttribute('data-markdown-copy') === 'inline-code') {
        return `\`${node.textContent || ''}\``;
      }
      if (node.classList.contains('vault-diagram-wrap')) {
        return `\n[内嵌 SVG 图表/流程图]\n\n`;
      }
      if (tag === 'img') {
        const alt = node.getAttribute('alt') || 'image';
        return `\n![${alt}](embedded-image)\n\n`;
      }
      if (tag === 'br') return '\n';
      if (tag === 'hr') return '\n---\n\n';

      const inner = Array.from(node.childNodes).map(walk).join('');
      if (/^h[1-6]$/.test(tag)) {
        const lvl = Number(tag[1]);
        return `\n${'#'.repeat(lvl)} ${inner.trim()}\n\n`;
      }
      if (tag === 'p') return `${inner.trim()}\n\n`;
      if (tag === 'strong' || tag === 'b') return `**${inner}**`;
      if (tag === 'em' || tag === 'i') return `*${inner}*`;
      if (tag === 'code') return `\`${inner}\``;
      if (tag === 'blockquote') {
        return (
          '\n' +
          inner
            .trim()
            .split('\n')
            .map((l) => `> ${l}`)
            .join('\n') +
          '\n\n'
        );
      }
      if (tag === 'a') {
        const href = node.getAttribute('href') || '';
        return href ? `[${inner.trim() || href}](${href})` : inner;
      }
      if (tag === 'li') return `- ${inner.trim().replace(/\n+/g, '\n  ')}\n`;
      if (tag === 'ul' || tag === 'ol') return `\n${inner}\n`;
      return inner;
    }

    return walk(root)
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /**
   * Main High-Fidelity Element Capture Pipeline
   */
  async function captureElement(liveRoot, pageTheme) {
    if (!liveRoot) {
      return {
        html: '',
        text: '',
        markdown: '',
        latexSources: [],
        features: { hasMath: false, hasSvg: false, hasCode: false, hasImage: false, hasTable: false }
      };
    }

    // Step 1: Collect live runtime snapshots before cloning
    const liveCanvases = Array.from(liveRoot.querySelectorAll('canvas'));
    const canvasSnapshots = liveCanvases.map((c) => {
      const rect = c.getBoundingClientRect();
      let dataUrl = '';
      try {
        dataUrl = c.toDataURL('image/png');
      } catch (_) {}
      return { dataUrl, width: Math.round(rect.width), height: Math.round(rect.height) };
    });

    const liveImgs = Array.from(liveRoot.querySelectorAll('img'));
    const imgPromises = liveImgs.map((img) => {
      const src = img.currentSrc || img.getAttribute('src') || '';
      return imageToDataUrl(img, src);
    });

    const liveSvgs = Array.from(liveRoot.querySelectorAll('svg'));
    const liveIframes = Array.from(liveRoot.querySelectorAll('iframe'));

    // Capture embedded iframes (ChatGPT 2026 visual diagrams / flowcharts / widgets)
    const iframeSnapshots = [];
    for (const ifr of liveIframes) {
      iframeSnapshots.push(await captureIframeWidget(ifr, pageTheme));
    }

    // Detect Open Shadow DOM hosts (Web Component diagrams)
    const liveShadowHosts = Array.from(liveRoot.querySelectorAll('*')).filter(
      (el) => el.shadowRoot && !el.hasAttribute('data-ai-vault-ui')
    );

    // Mark live elements with exact 1-to-1 indices before cloning so DOM mutations in clone never shift indices
    liveCanvases.forEach((el, i) => el.setAttribute('data-vault-cv-idx', String(i)));
    liveImgs.forEach((el, i) => el.setAttribute('data-vault-img-idx', String(i)));
    liveSvgs.forEach((el, i) => el.setAttribute('data-vault-svg-idx', String(i)));
    liveIframes.forEach((el, i) => el.setAttribute('data-vault-ifr-idx', String(i)));
    liveShadowHosts.forEach((el, i) => el.setAttribute('data-vault-sh-idx', String(i)));

    // Clone the entire DOM subtree
    const clone = liveRoot.cloneNode(true);

    // Clean temporary markers off live DOM immediately
    liveCanvases.forEach((el) => el.removeAttribute('data-vault-cv-idx'));
    liveImgs.forEach((el) => el.removeAttribute('data-vault-img-idx'));
    liveSvgs.forEach((el) => el.removeAttribute('data-vault-svg-idx'));
    liveIframes.forEach((el) => el.removeAttribute('data-vault-ifr-idx'));
    liveShadowHosts.forEach((el) => el.removeAttribute('data-vault-sh-idx'));

    // Step 1b: Flatten Open Shadow DOM content into cloned hosts
    let hasSvg = false;
    let hasImage = false;
    liveShadowHosts.forEach((liveHost, i) => {
      const cloneHost = clone.querySelector(`[data-vault-sh-idx="${i}"]`);
      if (!cloneHost) return;
      cloneHost.removeAttribute('data-vault-sh-idx');
      const sr = liveHost.shadowRoot;
      if (!sr) return;
      const srClone = document.createElement('div');
      srClone.className = 'vault-shadow-flat';
      Array.from(sr.childNodes).forEach((ch) => srClone.appendChild(ch.cloneNode(true)));
      const lSvgs = sr.querySelectorAll('svg');
      const cSvgs = srClone.querySelectorAll('svg');
      for (let k = 0; k < Math.min(lSvgs.length, cSvgs.length); k++) {
        if (isDiagramSvg(lSvgs[k])) {
          preserveSvgStyles(lSvgs[k], cSvgs[k]);
          hasSvg = true;
        }
      }
      cloneHost.appendChild(srClone);
    });

    // Step 2: Replace <canvas> with high-res PNG <img>
    liveCanvases.forEach((_lc, i) => {
      const cEl = clone.querySelector(`[data-vault-cv-idx="${i}"]`);
      if (!cEl) return;
      cEl.removeAttribute('data-vault-cv-idx');
      const snap = canvasSnapshots[i];
      if (snap && snap.dataUrl) {
        const img = document.createElement('img');
        img.src = snap.dataUrl;
        img.alt = 'Canvas 图表';
        if (snap.width > 0) img.style.width = `${snap.width}px`;
        img.style.maxWidth = '100%';
        cEl.replaceWith(img);
        hasImage = true;
      } else {
        cEl.remove();
      }
    });

    // Step 2b: Replace embedded <iframe> diagrams with captured vector SVG / PNG / self-contained srcdoc
    liveIframes.forEach((_li, i) => {
      const cIfr = clone.querySelector(`[data-vault-ifr-idx="${i}"]`);
      if (!cIfr) return;
      cIfr.removeAttribute('data-vault-ifr-idx');
      const snap = iframeSnapshots[i];
      if (!snap) {
        cIfr.remove();
        return;
      }
      if (snap.kind === 'svg' && snap.svgHtml) {
        const wrap = document.createElement('div');
        wrap.className = `vault-diagram-wrap ${
          snap.theme === 'dark' ? 'vault-diagram-dark-canvas' : 'vault-diagram-light-canvas'
        }`;
        wrap.title = '点击放大查看图表';
        wrap.innerHTML = snap.svgHtml;
        cIfr.replaceWith(wrap);
        hasSvg = true;
      } else if (snap.kind === 'image' && snap.dataUrl) {
        const img = document.createElement('img');
        img.src = snap.dataUrl;
        img.alt = '流程图 / 可视化图表';
        if (snap.width > 0) img.style.width = `${snap.width}px`;
        img.style.maxWidth = '100%';
        cIfr.replaceWith(img);
        hasImage = true;
      } else if (snap.kind === 'srcdoc' && snap.srcdoc) {
        const safeFrame = document.createElement('iframe');
        safeFrame.className = 'vault-widget-frame';
        safeFrame.setAttribute('sandbox', 'allow-same-origin');
        safeFrame.setAttribute('srcdoc', snap.srcdoc);
        safeFrame.style.height = `${Math.max(snap.height || 360, 180)}px`;
        cIfr.replaceWith(safeFrame);
        hasSvg = true;
      } else {
        cIfr.remove();
      }
    });

    // Step 3: Preserve diagram SVGs with computed styles before stripping buttons
    const svgWrapQueue = [];
    liveSvgs.forEach((liveSvg, i) => {
      const cloneSvg = clone.querySelector(`[data-vault-svg-idx="${i}"]`);
      if (!cloneSvg) return;
      cloneSvg.removeAttribute('data-vault-svg-idx');

      // Remove broken sprite <use href="/cdn/..."> UI icons (they don't resolve offline)
      const useEl = cloneSvg.querySelector('use');
      if (useEl) {
        const href = useEl.getAttribute('href') || useEl.getAttribute('xlink:href') || '';
        if (href.startsWith('/') && !isDiagramSvg(liveSvg)) {
          cloneSvg.remove();
          return;
        }
      }

      if (isDiagramSvg(liveSvg)) {
        preserveSvgStyles(liveSvg, cloneSvg);
        const lum = getLuminanceFromBg(liveSvg);
        const canvasTheme = lum !== null ? (lum < 128 ? 'dark' : 'light') : pageTheme;
        svgWrapQueue.push({ cloneSvg, canvasTheme });
        hasSvg = true;
      }
    });

    // Step 4: Resolve and embed all original images as Base64 Data URIs
    const resolvedImgUrls = await Promise.all(imgPromises);
    liveImgs.forEach((liveImg, i) => {
      const cImg = clone.querySelector(`[data-vault-img-idx="${i}"]`);
      if (!cImg) return;
      cImg.removeAttribute('data-vault-img-idx');
      const finalUrl = resolvedImgUrls[i];
      if (finalUrl) {
        cImg.setAttribute('src', finalUrl);
        cImg.removeAttribute('srcset');
        cImg.removeAttribute('loading');
        if (isTinyFavicon(liveImg, finalUrl)) {
          cImg.setAttribute('data-vault-icon', '1');
        } else {
          hasImage = true;
        }
      }
    });

    // Step 5: Strip interactive page controls, hidden/inert drafts, screen-reader labels, and injected Vault UI
    clone
      .querySelectorAll(
        'script, noscript, iframe:not(.vault-widget-frame), textarea, input, .sr-only, [inert], [hidden], .turn-action-controls, [data-markdown-copy="exclude"], .ait-chat-time-label, .ai-vault-injected, [data-ai-vault-ui]'
      )
      .forEach((el) => {
        if (!el.closest('.katex')) el.remove();
      });

    // Remove elements explicitly hidden via inline display:none (e.g. collapsed ChatGPT reasoning drafts)
    clone.querySelectorAll('[style*="display: none"], [style*="display:none"]').forEach((el) => {
      if (!el.closest('.katex, svg')) el.remove();
    });

    // Remove <style> outside of <svg> and flattened shadow widgets
    clone.querySelectorAll('style').forEach((st) => {
      if (!st.closest('svg, .vault-shadow-flat')) st.remove();
    });

    // Remove buttons (like copy/like/edit/run buttons inside message or code blocks)
    clone.querySelectorAll('button, [role="toolbar"]').forEach((btn) => {
      if (!btn.closest('svg')) btn.remove();
    });

    // Step 6: Normalize Code Blocks (both ChatGPT 2026 [data-markdown-copy="code-block"] and standard <pre>)
    let hasCode = false;
    const formatCodeLang = (rawLang) => {
      const clean = String(rawLang || '').trim();
      if (!clean || /^(text|plaintext|plain)$/i.test(clean)) return '纯文本';
      return clean;
    };
    const buildVaultCodeBlock = (langLabel, codeEl) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'vault-code-block';

      const header = document.createElement('div');
      header.className = 'vault-code-header';

      const langSpan = document.createElement('span');
      langSpan.className = 'vault-code-lang';
      langSpan.textContent = formatCodeLang(langLabel);

      const copyBtn = document.createElement('button');
      copyBtn.type = 'button';
      copyBtn.className = 'vault-copy-btn';
      copyBtn.textContent = '复制代码';

      header.appendChild(langSpan);
      header.appendChild(copyBtn);

      const cleanPre = document.createElement('pre');
      const cleanCode = codeEl.cloneNode(true);
      cleanCode.removeAttribute('class');
      cleanPre.appendChild(cleanCode);

      wrapper.appendChild(header);
      wrapper.appendChild(cleanPre);
      return wrapper;
    };

    // 6a. ChatGPT 2026 div-based code blocks (no <pre> wrapper!)
    const chatgptCodeBlocks = Array.from(clone.querySelectorAll('[data-markdown-copy="code-block"]'));
    chatgptCodeBlocks.forEach((block) => {
      const codeEl = block.querySelector('code') || block.querySelector('[data-code-block-source="true"]');
      if (!codeEl) return;
      hasCode = true;
      const lang =
        block.getAttribute('data-language') ||
        codeEl.getAttribute('data-language') ||
        'plaintext';
      let codeNode = codeEl;
      if (codeNode.tagName.toLowerCase() !== 'code') {
        const c = document.createElement('code');
        c.innerHTML = codeNode.innerHTML;
        codeNode = c;
      }
      block.replaceWith(buildVaultCodeBlock(lang, codeNode));
    });

    // 6b. Standard <pre><code> blocks (DeepSeek / Claude / Gemini / classic ChatGPT)
    const pres = Array.from(clone.querySelectorAll('pre')).filter((p) => !p.closest('.vault-code-block'));
    pres.forEach((pre) => {
      const codeEl = pre.querySelector('code');
      if (!codeEl) return;
      hasCode = true;
      const lang = detectCodeLanguage(pre);
      pre.replaceWith(buildVaultCodeBlock(lang, codeEl));
    });

    // 6c. Normalize ChatGPT 2026 <span data-markdown-copy="inline-code"> into semantic <code> pills
    clone.querySelectorAll('[data-markdown-copy="inline-code"]').forEach((el) => {
      if (el.closest('pre, .vault-code-block')) return;
      if (el.tagName.toLowerCase() === 'code') return;
      const code = document.createElement('code');
      code.textContent = el.textContent || '';
      el.replaceWith(code);
    });

    // Step 7: Wrap diagram SVGs in responsive zoomable frame & unwrap clipping parent boxes
    svgWrapQueue.forEach(({ cloneSvg, canvasTheme }) => {
      if (!cloneSvg.isConnected && !clone.contains(cloneSvg)) return;
      if (cloneSvg.closest('.vault-diagram-wrap')) return;

      // Clear any max-height clipping inline style on the SVG itself so full flowchart shows cleanly
      cloneSvg.style.maxHeight = 'none';
      cloneSvg.style.height = 'auto';

      const wrap = document.createElement('div');
      wrap.className = `vault-diagram-wrap ${
        canvasTheme === 'dark' ? 'vault-diagram-dark-canvas' : 'vault-diagram-light-canvas'
      }`;
      wrap.title = '点击放大查看图表';

      // If this SVG sits inside ChatGPT's Mermaid clipping wrapper (e.g. [data-mermaid-render-status] or
      // single-diagram overflow-hidden flex container), replace that clipping box cleanly!
      let replaceTarget = cloneSvg;
      const mermaidHolder = cloneSvg.closest('[data-mermaid-render-status]');
      if (mermaidHolder && clone.contains(mermaidHolder)) {
        replaceTarget = mermaidHolder;
        // Walk up one more level if parent ONLY wraps this mermaidHolder (e.g. overflow-hidden flex card)
        const p = mermaidHolder.parentElement;
        if (
          p &&
          p !== clone &&
          p.children.length === 1 &&
          (p.textContent || '').trim() === (mermaidHolder.textContent || '').trim()
        ) {
          replaceTarget = p;
        }
      }

      replaceTarget.replaceWith(wrap);
      wrap.appendChild(cloneSvg);
    });

    // Step 8: Wrap tables for smooth horizontal scrolling
    let hasTable = false;
    clone.querySelectorAll('table').forEach((tbl) => {
      hasTable = true;
      if (tbl.parentElement && tbl.parentElement.classList.contains('vault-table-wrap')) return;
      const wrap = document.createElement('div');
      wrap.className = 'vault-table-wrap';
      tbl.replaceWith(wrap);
      wrap.appendChild(tbl);
    });

    // Step 9: Process KaTeX math nodes & extract raw LaTeX sources
    const latexSources = [];
    let hasMath = false;
    clone.querySelectorAll('.katex').forEach((kEl) => {
      hasMath = true;
      const ann = kEl.querySelector('annotation[encoding="application/x-tex"]');
      if (ann && ann.textContent) {
        const tex = ann.textContent.trim();
        if (tex) {
          latexSources.push(tex);
          kEl.setAttribute('data-vault-tex', tex);
        }
      }
    });
    if (clone.querySelector('mjx-container')) {
      hasMath = true;
    }

    // Step 10: Sanitize inline event handlers & mark external links safely
    clone.querySelectorAll('*').forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.toLowerCase().startsWith('on')) {
          el.removeAttribute(attr.name);
        }
      }
      if (el.tagName === 'A') {
        const href = el.getAttribute('href') || '';
        if (href.startsWith('http://') || href.startsWith('https://')) {
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        }
      }
    });

    const text = (clone.textContent || '').replace(/\s+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    const markdown = domToMarkdown(clone);

    return {
      html: clone.innerHTML,
      text,
      markdown,
      latexSources,
      features: {
        hasMath,
        hasSvg,
        hasCode,
        hasImage,
        hasTable
      }
    };
  }

  function mergeFeatures(list) {
    const out = {
      hasMath: false,
      hasSvg: false,
      hasCode: false,
      hasImage: false,
      hasTable: false,
      hasThinking: false
    };
    for (const f of list) {
      if (!f) continue;
      for (const k of Object.keys(out)) {
        if (f[k]) out[k] = true;
      }
    }
    return out;
  }

  async function captureElementsList(liveRoots, pageTheme) {
    const valid = (Array.isArray(liveRoots) ? liveRoots : [liveRoots]).filter(Boolean);
    if (!valid.length) return await captureElement(null, pageTheme);
    if (valid.length === 1) return await captureElement(valid[0], pageTheme);

    const caps = [];
    for (const root of valid) {
      caps.push(await captureElement(root, pageTheme));
    }
    return {
      html: caps.map((c) => c.html).filter(Boolean).join('\n'),
      text: caps.map((c) => c.text).filter(Boolean).join('\n\n'),
      markdown: caps.map((c) => c.markdown).filter(Boolean).join('\n\n'),
      latexSources: caps.flatMap((c) => c.latexSources || []),
      features: mergeFeatures(caps.map((c) => c.features))
    };
  }

  /**
   * Capture a single turn (default mode: 'qa' = user question + assistant answer; or 'answer' = assistant only)
   */
  NS.captureTurn = async function (adapter, turn, mode = 'qa') {
    const pageTheme = adapter.detectTheme();
    const messages = [];
    const featureList = [];

    // Defensive check: if assistant contentEl accidentally contains an embedded user-message block,
    // separate it cleanly so the user's question NEVER leaks into the assistant's reply!
    let userEl = turn.userContentEl || null;
    let assistantEls = (turn.contentEls && turn.contentEls.length ? turn.contentEls : [turn.contentEl]).filter(Boolean);

    if (assistantEls.length === 1 && assistantEls[0].querySelector('[data-transcript-key^="user-message-"]')) {
      const box = assistantEls[0];
      if (!userEl) {
        const uBlock = box.querySelector('[data-transcript-key^="user-message-"]');
        userEl =
          (uBlock && (uBlock.querySelector('[data-user-message-bubble="true"] .whitespace-pre-wrap') || uBlock.querySelector('[data-user-message-bubble="true"]') || uBlock)) ||
          null;
      }
      const pureAssistant = Array.from(box.querySelectorAll('[data-transcript-key^="assistant-message-"]'));
      if (pureAssistant.length > 0) {
        assistantEls = pureAssistant;
      }
    }

    if (mode === 'qa' && userEl) {
      const userCap = await captureElement(userEl, pageTheme);
      if (userCap.text || userCap.html) {
        messages.push({
          role: 'user',
          html: userCap.html,
          text: userCap.text,
          markdown: userCap.markdown,
          latexSources: userCap.latexSources,
          thinkingHtml: ''
        });
        featureList.push(userCap.features);
      }
    }

    const ansCap = await captureElementsList(assistantEls, pageTheme);
    let thinkingHtml = '';
    if (turn.thinkingEl) {
      const thinkCap = await captureElement(turn.thinkingEl, pageTheme);
      thinkingHtml = thinkCap.html;
      featureList.push(thinkCap.features);
      if (thinkingHtml) featureList.push({ hasThinking: true });
    }

    messages.push({
      role: 'assistant',
      html: ansCap.html,
      text: ansCap.text,
      markdown: ansCap.markdown,
      latexSources: ansCap.latexSources,
      thinkingHtml
    });
    featureList.push(ansCap.features);

    const userText = messages.find((m) => m.role === 'user')?.text || '';
    const convTitle = adapter.getConversationTitle();
    const autoTitle = (userText || convTitle || ansCap.text || 'AI 对话收藏')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 68);

    const summary = (ansCap.text || userText).replace(/\s+/g, ' ').trim().slice(0, 180);
    const convId = adapter.getConversationId();
    const sourceKey = `${adapter.id}:${convId}:${turn.turnId}:${mode}`;

    return {
      sourceKey,
      platform: adapter.id,
      mode,
      title: autoTitle,
      conversationTitle: convTitle,
      sourceUrl: location.href,
      sourceTheme: pageTheme,
      messages,
      summary,
      features: mergeFeatures(featureList)
    };
  };

  /**
   * Capture the entire visible conversation thread
   */
  NS.captureFullConversation = async function (adapter) {
    const pageTheme = adapter.detectTheme();
    const rawTurns = adapter.getAllTurns();
    if (!rawTurns.length) {
      throw new Error('当前页面未检测到可收藏的对话内容');
    }

    const messages = [];
    const featureList = [];
    for (const item of rawTurns) {
      const targets = item.contentEls && item.contentEls.length ? item.contentEls : [item.contentEl];
      const cap = await captureElementsList(targets, pageTheme);
      let thinkingHtml = '';
      if (item.thinkingEl) {
        const tCap = await captureElement(item.thinkingEl, pageTheme);
        thinkingHtml = tCap.html;
        featureList.push(tCap.features);
        if (thinkingHtml) featureList.push({ hasThinking: true });
      }
      messages.push({
        role: item.role,
        html: cap.html,
        text: cap.text,
        markdown: cap.markdown,
        latexSources: cap.latexSources,
        thinkingHtml
      });
      featureList.push(cap.features);
    }

    const convTitle = adapter.getConversationTitle();
    const firstUser = messages.find((m) => m.role === 'user')?.text || '';
    const firstAssistant = messages.find((m) => m.role === 'assistant')?.text || '';
    const title = (convTitle && !/^(ChatGPT|DeepSeek|Claude|Gemini)\s*对话$/.test(convTitle)
      ? convTitle
      : firstUser || convTitle || '完整 AI 对话'
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 72);

    const convId = adapter.getConversationId();
    return {
      sourceKey: `${adapter.id}:${convId}:full_conversation`,
      platform: adapter.id,
      mode: 'conversation',
      title,
      conversationTitle: convTitle,
      sourceUrl: location.href,
      sourceTheme: pageTheme,
      messages,
      summary: (firstAssistant || firstUser).replace(/\s+/g, ' ').trim().slice(0, 180),
      features: mergeFeatures(featureList)
    };
  };
})();
