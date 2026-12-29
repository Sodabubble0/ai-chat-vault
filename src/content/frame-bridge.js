/**
 * Runs inside embedded diagram/widget iframes (including ChatGPT's Double-Iframe Sandbox:
 * outer *.web-sandbox.oaiusercontent.com proxy -> inner sandbox="allow-scripts" srcdoc guest).
 * Recursively relays capture requests down to the deepest content iframe and returns
 * vector SVG, Canvas PNG, or a complete static self-contained srcdoc HTML snapshot.
 */
(function () {
  if (window === window.top) return;

  function inlineSvgStyles(liveSvg, clonedSvg) {
    const rect = liveSvg.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);

    if (!clonedSvg.getAttribute('xmlns')) {
      clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    if (!clonedSvg.getAttribute('viewBox') && w > 0 && h > 0) {
      clonedSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    }
    if (w > 0) clonedSvg.setAttribute('width', String(w));
    if (h > 0) clonedSvg.setAttribute('height', String(h));

    const svgStyle = getComputedStyle(liveSvg);
    if (svgStyle.color) clonedSvg.style.color = svgStyle.color;
    if (svgStyle.fontFamily) clonedSvg.style.fontFamily = svgStyle.fontFamily;

    const liveNodes = liveSvg.querySelectorAll('*');
    const cloneNodes = clonedSvg.querySelectorAll('*');
    const len = Math.min(liveNodes.length, cloneNodes.length);
    const props = [
      'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity',
      'stroke-dasharray', 'opacity', 'color', 'font-family', 'font-size',
      'font-weight', 'text-anchor', 'dominant-baseline'
    ];

    for (let i = 0; i < len; i++) {
      const ln = liveNodes[i];
      const cn = cloneNodes[i];
      const tag = ln.tagName.toLowerCase();
      if (tag === 'style' || tag === 'defs' || tag === 'clippath' || tag === 'marker') continue;
      const cs = getComputedStyle(ln);
      if (
        tag === 'path' || tag === 'rect' || tag === 'circle' || tag === 'ellipse' ||
        tag === 'polygon' || tag === 'polyline' || tag === 'line' || tag === 'text' || tag === 'tspan'
      ) {
        for (const p of props) {
          const val = cs.getPropertyValue(p);
          if (val && val !== 'normal' && val !== 'auto') {
            cn.style.setProperty(p, val);
          }
        }
      } else if (ln.closest('foreignObject')) {
        if (cs.color) cn.style.color = cs.color;
        if (cs.fontSize) cn.style.fontSize = cs.fontSize;
        if (cs.fontFamily) cn.style.fontFamily = cs.fontFamily;
        if (cs.fontWeight) cn.style.fontWeight = cs.fontWeight;
        if (cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') {
          cn.style.backgroundColor = cs.backgroundColor;
        }
      }
    }
  }

  function collectAllCssText() {
    const chunks = [];
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        const rules = sheet.cssRules;
        if (rules) {
          for (const r of Array.from(rules)) {
            chunks.push(r.cssText);
          }
        }
      } catch (_) {}
    }
    // Also grab inline <style> tags in case cssRules missed anything
    document.querySelectorAll('style').forEach((st) => {
      const txt = st.textContent || '';
      if (txt && !chunks.includes(txt)) chunks.push(txt);
    });
    return chunks.join('\n');
  }

  function detectBgTheme() {
    try {
      const bg = getComputedStyle(document.body || document.documentElement).backgroundColor;
      const m = bg && bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (m) {
        const alpha = m[4] === undefined ? 1 : parseFloat(m[4]);
        if (alpha > 0.15) {
          const lum = 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
          return lum < 128 ? 'dark' : 'light';
        }
      }
    } catch (_) {}
    return 'light';
  }

  function requestChildFrame(childIframe, depth, timeoutMs = 1100) {
    return new Promise((resolve) => {
      if (!childIframe || !childIframe.contentWindow || depth > 4) {
        resolve(null);
        return;
      }
      const reqId = `vault_sub_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
      let doneFlag = false;
      const finish = (val) => {
        if (doneFlag) return;
        doneFlag = true;
        window.removeEventListener('message', onMsg);
        clearTimeout(timer);
        resolve(val);
      };
      const onMsg = (ev) => {
        const d = ev.data;
        if (!d || d.type !== 'AI_VAULT_CAPTURE_FRAME_RESULT' || d.reqId !== reqId) return;
        finish(d.ok ? d.result : null);
      };
      const timer = setTimeout(() => finish(null), timeoutMs);
      window.addEventListener('message', onMsg);
      try {
        childIframe.contentWindow.postMessage(
          { type: 'AI_VAULT_CAPTURE_FRAME', reqId, depth: depth + 1 },
          '*'
        );
      } catch (_) {
        finish(null);
      }
    });
  }

  async function captureCurrentFrame(depth = 0) {
    const body = document.body;
    if (!body) return null;

    // Step 0: Check for nested child iframes FIRST (ChatGPT Double-Iframe Sandbox architecture!)
    const childIframes = Array.from(body.querySelectorAll('iframe')).filter((ifr) => {
      const r = ifr.getBoundingClientRect();
      return r.width >= 80 && r.height >= 50;
    });
    if (childIframes.length > 0) {
      // Relay down to the largest inner guest iframe
      childIframes.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return rb.width * rb.height - ra.width * ra.height;
      });
      const innerResult = await requestChildFrame(childIframes[0], depth, 1100);
      if (innerResult) {
        return innerResult;
      }
      // If this outer proxy frame ONLY contains an unresponsive inner iframe and no real content itself,
      // return null so the parent falls back cleanly to high-DPI screenshot capture instead of saving an empty shell!
      const outerText = (body.textContent || '').trim();
      const outerSvgs = body.querySelectorAll('svg').length;
      const outerCanvases = body.querySelectorAll('canvas').length;
      if (outerText.length < 20 && outerSvgs === 0 && outerCanvases === 0) {
        return null;
      }
    }

    // Step 1: Single large SVG diagram (e.g. Mermaid / Flowchart / Architecture diagram)
    const svgs = Array.from(body.querySelectorAll('svg')).filter((s) => {
      if (s.closest('button')) return false;
      const r = s.getBoundingClientRect();
      return r.width >= 100 && r.height >= 60;
    });

    const nonSvgText = (() => {
      const tmp = body.cloneNode(true);
      tmp.querySelectorAll('svg, script, style, button').forEach((el) => el.remove());
      return (tmp.textContent || '').trim();
    })();

    if (svgs.length === 1 && nonSvgText.length < 30) {
      const liveSvg = svgs[0];
      const cloneSvg = liveSvg.cloneNode(true);
      inlineSvgStyles(liveSvg, cloneSvg);
      return {
        kind: 'svg',
        svgHtml: cloneSvg.outerHTML,
        theme: detectBgTheme(),
        width: Math.round(liveSvg.getBoundingClientRect().width),
        height: Math.round(liveSvg.getBoundingClientRect().height)
      };
    }

    // Step 2: Single large Canvas chart
    const canvases = Array.from(body.querySelectorAll('canvas')).filter((c) => {
      const r = c.getBoundingClientRect();
      return r.width >= 100 && r.height >= 60;
    });
    if (canvases.length === 1 && nonSvgText.length < 30) {
      try {
        const dataUrl = canvases[0].toDataURL('image/png');
        const r = canvases[0].getBoundingClientRect();
        return {
          kind: 'image',
          dataUrl,
          width: Math.round(r.width),
          height: Math.round(r.height)
        };
      } catch (_) {}
    }

    // Check if frame actually has meaningful visible content
    const hasContent =
      svgs.length > 0 ||
      canvases.length > 0 ||
      body.querySelectorAll('img').length > 0 ||
      nonSvgText.length >= 10;
    if (!hasContent) return null;

    // Step 3: Hybrid HTML + SVG diagram (e.g. HTML rounded boxes + SVG arrow overlay)
    const liveCanvases = Array.from(body.querySelectorAll('canvas'));
    const canvasSnaps = liveCanvases.map((c) => {
      try {
        return { url: c.toDataURL('image/png'), w: Math.round(c.getBoundingClientRect().width) };
      } catch (_) {
        return null;
      }
    });
    const liveAllSvgs = Array.from(body.querySelectorAll('svg'));

    const cloneBody = body.cloneNode(true);
    const cloneAllSvgs = Array.from(cloneBody.querySelectorAll('svg'));
    for (let i = 0; i < Math.min(liveAllSvgs.length, cloneAllSvgs.length); i++) {
      inlineSvgStyles(liveAllSvgs[i], cloneAllSvgs[i]);
    }
    const cloneCanvases = Array.from(cloneBody.querySelectorAll('canvas'));
    cloneCanvases.forEach((cEl, i) => {
      const snap = canvasSnaps[i];
      if (snap && snap.url) {
        const img = document.createElement('img');
        img.src = snap.url;
        if (snap.w > 0) img.style.width = `${snap.w}px`;
        img.style.maxWidth = '100%';
        cEl.replaceWith(img);
      }
    });
    cloneBody.querySelectorAll('script, noscript, iframe').forEach((el) => el.remove());

    const cssText = collectAllCssText();
    const docHeight = Math.max(
      document.documentElement.scrollHeight || 0,
      body.scrollHeight || 0,
      Math.round(body.getBoundingClientRect().height)
    );
    const bodyBg = getComputedStyle(body).backgroundColor || '#ffffff';
    const bodyColor = getComputedStyle(body).color || '#111827';
    const bodyFont = getComputedStyle(body).fontFamily || 'sans-serif';

    const srcdoc = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>${cssText}\nhtml,body{margin:0;padding:8px;box-sizing:border-box;background:${bodyBg};color:${bodyColor};font-family:${bodyFont};overflow:auto;}</style></head><body>${cloneBody.innerHTML}</body></html>`;

    return {
      kind: 'srcdoc',
      srcdoc,
      theme: detectBgTheme(),
      height: Math.max(docHeight + 20, 160)
    };
  }

  window.addEventListener('message', (event) => {
    const data = event.data;
    if (!data || data.type !== 'AI_VAULT_CAPTURE_FRAME' || !data.reqId) return;
    const depth = Number(data.depth || 0);
    captureCurrentFrame(depth)
      .then((result) => {
        event.source?.postMessage(
          {
            type: 'AI_VAULT_CAPTURE_FRAME_RESULT',
            reqId: data.reqId,
            ok: Boolean(result),
            result
          },
          '*'
        );
      })
      .catch((err) => {
        event.source?.postMessage(
          {
            type: 'AI_VAULT_CAPTURE_FRAME_RESULT',
            reqId: data.reqId,
            ok: false,
            error: err.message || String(err)
          },
          '*'
        );
      });
  });
})();
