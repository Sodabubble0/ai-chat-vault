import { VAULT_RENDER_CSS } from './render-styles.js';
import { getPlatformInfo, formatTime, sanitizeFilename } from './constants.js';

let cachedInlineKatexCss = null;

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Loads assets/katex/katex.min.css and embeds all local .woff2 fonts as Base64 Data URIs.
 * Cached in memory so subsequent exports are instantaneous.
 */
async function getInlinedKatexCss() {
  if (cachedInlineKatexCss !== null) return cachedInlineKatexCss;
  try {
    const cssUrl = chrome.runtime.getURL('assets/katex/katex.min.css');
    const resp = await fetch(cssUrl);
    if (!resp.ok) throw new Error('Failed to load local katex.min.css');
    let cssText = await resp.text();

    const fontRegex = /url\((['"]?)(fonts\/[^)'"]+\.woff2)\1\)/g;
    const matches = [...cssText.matchAll(fontRegex)];
    const uniquePaths = [...new Set(matches.map((m) => m[2]))];

    const dataUriMap = new Map();
    await Promise.all(
      uniquePaths.map(async (relPath) => {
        try {
          const fUrl = chrome.runtime.getURL(`assets/katex/${relPath}`);
          const fResp = await fetch(fUrl);
          if (!fResp.ok) return;
          const buf = await fResp.arrayBuffer();
          const b64 = arrayBufferToBase64(buf);
          dataUriMap.set(relPath, `data:font/woff2;base64,${b64}`);
        } catch (_) {
          // ignore individual font error
        }
      })
    );

    cssText = cssText.replace(fontRegex, (full, _quote, relPath) => {
      const uri = dataUriMap.get(relPath);
      return uri ? `url("${uri}")` : full;
    });

    cachedInlineKatexCss = cssText;
    return cachedInlineKatexCss;
  } catch (err) {
    console.warn('[AI Chat Vault] Inline KaTeX failed:', err);
    return '';
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderMessagesHtml(item) {
  const platform = getPlatformInfo(item.platform);

  // If user has edited this document in the notebook editor (or it's a blank note), render the edited HTML!
  if (item.editedHtml && item.editedHtml.trim()) {
    return `<article class="vault-prose vault-doc-body">${item.editedHtml}</article>`;
  }

  const messages = item.messages || [];
  return messages
    .map((msg) => {
      if (msg.role === 'user') {
        return `
        <section class="vault-msg-user">
          <div class="vault-msg-user-label">你的提问</div>
          <div class="vault-msg-user-bubble">${msg.html || escapeHtml(msg.text || '')}</div>
        </section>`;
      }
      const thinkingBlock = msg.thinkingHtml
        ? `<details class="vault-thinking">
            <summary>深度思考过程</summary>
            <div class="vault-thinking-body vault-prose">${msg.thinkingHtml}</div>
          </details>`
        : '';

      return `
      <section class="vault-msg-assistant">
        <div class="vault-msg-assistant-header">
          <span class="vault-avatar-badge" style="background:${platform.color}">${escapeHtml(platform.shortName)}</span>
          <span>${escapeHtml(platform.name)} 回答</span>
        </div>
        ${thinkingBlock}
        <article class="vault-prose">${msg.html || ''}</article>
      </section>`;
    })
    .join('\n');
}

export async function generateStandaloneHtml(item, options = {}) {
  const platform = getPlatformInfo(item.platform);
  const theme = options.theme || item.sourceTheme || 'light';
  const needMath = Boolean(item.features && item.features.hasMath);
  const katexCss = needMath ? await getInlinedKatexCss() : '';

  const tagsHtml = (item.tags || [])
    .map((t) => `<span class="meta-tag">#${escapeHtml(t)}</span>`)
    .join('');

  const noteHtml = item.note
    ? `<div class="note-box"><div class="note-title">个人笔记</div><div class="note-content">${escapeHtml(item.note).replace(/\n/g, '<br>')}</div></div>`
    : '';

  const threadHtml = renderMessagesHtml(item);
  const safeTitle = escapeHtml(item.title || 'AI 对话收藏');
  const sourceLinkHtml = item.sourceUrl
    ? `<a class="meta-link" href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">打开原对话 ↗</a>`
    : '';

  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${theme === 'dark' ? 'dark' : 'light'}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} - AI 对话收藏馆</title>
  <style>
${katexCss}
${VAULT_RENDER_CSS}

* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: var(--v-bg-subtle);
  color: var(--v-text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  min-height: 100vh;
}
.topbar {
  position: sticky;
  top: 0;
  z-index: 100;
  background: var(--v-bg-elevated);
  border-bottom: 1px solid var(--v-border);
  padding: 12px 24px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.topbar-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.platform-pill {
  display: inline-flex;
  align-items: center;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: #fff;
  background: ${platform.color};
  flex-shrink: 0;
}
.doc-title-bar {
  font-size: 15px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.topbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
.btn {
  border: 1px solid var(--v-border-strong);
  background: var(--v-bg);
  color: var(--v-text);
  border-radius: 8px;
  padding: 6px 12px;
  font-size: 12.5px;
  cursor: pointer;
  transition: background 0.15s;
}
.btn:hover { background: var(--v-bg-user); }
.layout {
  max-width: 1120px;
  margin: 24px auto 64px;
  padding: 0 20px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 230px;
  gap: 24px;
  align-items: start;
}
.layout.no-toc {
  max-width: 880px;
  grid-template-columns: minmax(0, 1fr);
}
.card {
  background: var(--v-bg);
  border: 1px solid var(--v-border);
  border-radius: 16px;
  padding: 28px 34px;
  box-shadow: var(--v-shadow);
  min-width: 0;
}
.doc-header {
  margin-bottom: 24px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--v-border);
}
.doc-header h1 {
  margin: 0 0 10px 0;
  font-size: 22px;
  line-height: 1.4;
}
.meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 14px;
  font-size: 12.5px;
  color: var(--v-text-secondary);
}
.meta-tag {
  background: var(--v-accent-soft);
  color: var(--v-accent);
  padding: 2px 8px;
  border-radius: 999px;
  font-weight: 500;
}
.meta-link {
  color: var(--v-link);
  text-decoration: none;
}
.meta-link:hover { text-decoration: underline; }
.note-box {
  margin-top: 14px;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--v-bg-blockquote);
  border-left: 3px solid var(--v-accent);
  font-size: 13.5px;
}
.note-title {
  font-weight: 600;
  font-size: 12px;
  color: var(--v-text-secondary);
  margin-bottom: 4px;
}
.toc {
  position: sticky;
  top: 72px;
  background: var(--v-bg);
  border: 1px solid var(--v-border);
  border-radius: 12px;
  padding: 14px 16px;
  font-size: 13px;
  max-height: calc(100vh - 96px);
  overflow-y: auto;
}
.toc-title {
  font-weight: 650;
  font-size: 12px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--v-text-muted);
  margin-bottom: 10px;
}
.toc a {
  display: block;
  color: var(--v-text-secondary);
  text-decoration: none;
  padding: 4px 0;
  line-height: 1.4;
}
.toc a:hover { color: var(--v-accent); }
.toc a.lvl-3 { padding-left: 12px; font-size: 12.5px; }
.toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  background: #111827;
  color: #fff;
  padding: 8px 16px;
  border-radius: 999px;
  font-size: 13px;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s;
  z-index: 100000;
}
.toast.show { opacity: 1; }
@media (max-width: 960px) {
  .layout { grid-template-columns: minmax(0, 1fr); }
  .toc { display: none; }
  .card { padding: 20px; }
}
@media print {
  .topbar, .toc, .vault-copy-btn { display: none !important; }
  .layout { max-width: 100%; margin: 0; padding: 0; }
  .card { border: none; box-shadow: none; padding: 0; }
}
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-left">
      <span class="platform-pill">${escapeHtml(platform.name)}</span>
      <span class="doc-title-bar">${safeTitle}</span>
    </div>
    <div class="topbar-actions">
      <button class="btn" id="toggleThemeBtn">切换深浅色</button>
      <button class="btn" id="printBtn">打印 / PDF</button>
    </div>
  </header>

  <main class="layout" id="mainLayout">
    <div class="card">
      <div class="doc-header">
        <h1>${safeTitle}</h1>
        <div class="meta-row">
          <span>收藏时间：${escapeHtml(formatTime(item.createdAt))}</span>
          <span>分类：${escapeHtml(item.folder || '默认收藏')}</span>
          ${sourceLinkHtml}
          ${tagsHtml}
        </div>
        ${noteHtml}
      </div>
      <div class="vault-thread" id="threadRoot">
        ${threadHtml}
      </div>
    </div>
    <aside class="toc" id="tocBox" style="display:none">
      <div class="toc-title">内容目录</div>
      <nav id="tocList"></nav>
    </aside>
  </main>

  <div class="toast" id="toast"></div>

  <script>
  (function () {
    const toast = document.getElementById('toast');
    let toastTimer = null;
    function showToast(msg) {
      toast.textContent = msg;
      toast.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
    }

    // Theme toggle
    document.getElementById('toggleThemeBtn').addEventListener('click', () => {
      const root = document.documentElement;
      const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
    });

    // Print / PDF
    document.getElementById('printBtn').addEventListener('click', () => window.print());

    // Copy code buttons
    document.querySelectorAll('.vault-copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const block = btn.closest('.vault-code-block');
        const code = block ? block.querySelector('pre code, pre') : null;
        if (!code) return;
        try {
          await navigator.clipboard.writeText(code.innerText || code.textContent || '');
          const old = btn.textContent;
          btn.textContent = '已复制 ✓';
          setTimeout(() => { btn.textContent = old; }, 1400);
        } catch (_) {
          showToast('复制失败，请手动选中复制');
        }
      });
    });

    // Click KaTeX math to copy LaTeX source
    document.querySelectorAll('.katex').forEach((el) => {
      el.title = '点击复制原始 LaTeX 公式';
      el.addEventListener('click', async (e) => {
        e.stopPropagation();
        const ann = el.querySelector('annotation[encoding="application/x-tex"]');
        const tex = (ann && ann.textContent) || el.getAttribute('data-vault-tex') || '';
        if (!tex) return;
        try {
          await navigator.clipboard.writeText(tex.trim());
          showToast('已复制 LaTeX 公式源码');
        } catch (_) {}
      });
    });

    // Lightbox for images & SVG diagrams
    function openLightbox(nodeClone) {
      const overlay = document.createElement('div');
      overlay.className = 'vault-lightbox';
      const inner = document.createElement('div');
      inner.className = 'vault-lightbox-inner';
      inner.appendChild(nodeClone);
      overlay.appendChild(inner);
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.remove();
      });
      document.addEventListener('keydown', function onKey(e) {
        if (e.key === 'Escape') { overlay.remove(); document.removeEventListener('keydown', onKey); }
      });
      document.body.appendChild(overlay);
    }

    document.querySelectorAll('.vault-prose img').forEach((img) => {
      img.addEventListener('click', () => openLightbox(img.cloneNode(true)));
    });
    document.querySelectorAll('.vault-diagram-wrap').forEach((wrap) => {
      wrap.addEventListener('click', () => {
        const svg = wrap.querySelector('svg');
        if (svg) openLightbox(svg.cloneNode(true));
      });
    });

    // Auto-resize embedded static widget iframes
    document.querySelectorAll('iframe.vault-widget-frame').forEach((ifr) => {
      const fit = () => {
        try {
          const doc = ifr.contentDocument;
          if (doc && doc.documentElement) {
            const h = Math.max(doc.documentElement.scrollHeight || 0, doc.body?.scrollHeight || 0);
            if (h > 60) ifr.style.height = (h + 16) + 'px';
          }
        } catch (_) {}
      };
      ifr.addEventListener('load', fit);
      setTimeout(fit, 150);
    });

    // Build Table of Contents
    const headings = document.querySelectorAll('#threadRoot .vault-prose h1, #threadRoot .vault-prose h2, #threadRoot .vault-prose h3');
    const layout = document.getElementById('mainLayout');
    if (headings.length >= 2) {
      const tocBox = document.getElementById('tocBox');
      const tocList = document.getElementById('tocList');
      headings.forEach((h, i) => {
        const id = 'sec-' + i;
        h.id = id;
        const a = document.createElement('a');
        a.href = '#' + id;
        a.textContent = h.textContent.trim();
        if (h.tagName === 'H3') a.className = 'lvl-3';
        tocList.appendChild(a);
      });
      tocBox.style.display = 'block';
    } else {
      layout.classList.add('no-toc');
    }
  })();
  </script>
</body>
</html>`;
}

export function generateMarkdown(item) {
  const platform = getPlatformInfo(item.platform);
  const lines = [
    `# ${item.title || 'AI 对话收藏'}`,
    '',
    item.docType === 'note' ? '- **类型**：个人笔记' : `- **平台**：${platform.name}`,
    `- **更新时间**：${formatTime(item.updatedAt || item.createdAt)}`,
    item.sourceUrl ? `- **原链接**：${item.sourceUrl}` : '',
    item.tags && item.tags.length ? `- **标签**：${item.tags.map((t) => `#${t}`).join(' ')}` : '',
    item.note ? `\n> **个人笔记**：${item.note}\n` : '',
    '---',
    ''
  ].filter((l) => l !== '');

  if (item.editedText && item.editedText.trim()) {
    lines.push(item.editedText);
    return lines.join('\n');
  }

  for (const msg of item.messages || []) {
    lines.push(msg.role === 'user' ? '## 提问' : `## ${platform.name} 回答`);
    lines.push('');
    lines.push(msg.markdown || msg.text || '');
    lines.push('');
  }
  return lines.join('\n');
}

export function triggerFileDownload(content, filename, mimeType = 'text/html;charset=utf-8') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitizeFilename(filename);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
