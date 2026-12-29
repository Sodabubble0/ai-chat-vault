/**
 * High-fidelity rendering CSS modeled after ChatGPT Web UI.
 * Shared by both the built-in Local Library Reader and standalone exported HTML files.
 */
export const VAULT_RENDER_CSS = `
:root,
[data-theme="light"] {
  --v-bg: #ffffff;
  --v-bg-subtle: #f7f7f8;
  --v-bg-elevated: #ffffff;
  --v-bg-user: #f4f4f4;
  --v-bg-code: #f5f5f5;
  --v-bg-code-header: #ededee;
  --v-bg-inline-code: #ececec;
  --v-bg-blockquote: #f8fafc;
  --v-bg-table-head: #f3f4f6;
  --v-bg-table-stripe: #fafafa;
  --v-bg-diagram: #ffffff;
  --v-bg-thinking: #f8f9fb;
  --v-text: #0d0d0d;
  --v-text-secondary: #5d5d5d;
  --v-text-muted: #8e8ea0;
  --v-border: #e5e5e5;
  --v-border-strong: #d1d5db;
  --v-accent: #10a37f;
  --v-accent-soft: rgba(16, 163, 127, 0.12);
  --v-link: #2563eb;
  --v-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
  /* Syntax Highlight (Light) */
  --hl-keyword: #cf222e;
  --hl-string: #0a3069;
  --hl-comment: #6e7781;
  --hl-number: #0550ae;
  --hl-title: #8250df;
  --hl-attr: #953800;
  --hl-built-in: #0550ae;
  --hl-tag: #116329;
}

[data-theme="dark"] {
  --v-bg: #212121;
  --v-bg-subtle: #171717;
  --v-bg-elevated: #2a2a2a;
  --v-bg-user: #2f2f2f;
  --v-bg-code: #0d0d0d;
  --v-bg-code-header: #262626;
  --v-bg-inline-code: #343434;
  --v-bg-blockquote: #262626;
  --v-bg-table-head: #2b2b2b;
  --v-bg-table-stripe: #252525;
  --v-bg-diagram: #1b1b1d;
  --v-bg-thinking: #262628;
  --v-text: #ececec;
  --v-text-secondary: #b4b4b4;
  --v-text-muted: #8e8ea0;
  --v-border: #383838;
  --v-border-strong: #4d4d4d;
  --v-accent: #10a37f;
  --v-accent-soft: rgba(16, 163, 127, 0.18);
  --v-link: #60a5fa;
  --v-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
  /* Syntax Highlight (Dark) */
  --hl-keyword: #ff7b72;
  --hl-string: #a5d6ff;
  --hl-comment: #8b949e;
  --hl-number: #79c0ff;
  --hl-title: #d2a8ff;
  --hl-attr: #ffa657;
  --hl-built-in: #79c0ff;
  --hl-tag: #7ee787;
}

/* Conversation Thread Layout */
.vault-thread {
  display: flex;
  flex-direction: column;
  gap: 24px;
  color: var(--v-text);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", Roboto, Helvetica, Arial, sans-serif;
  font-size: 15.5px;
  line-height: 1.75;
  word-wrap: break-word;
  overflow-wrap: break-word;
}

/* User Question Bubble */
.vault-msg-user {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.vault-msg-user-label {
  font-size: 12px;
  color: var(--v-text-muted);
  margin-bottom: 6px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.vault-msg-user-bubble {
  max-width: 86%;
  background: var(--v-bg-user);
  color: var(--v-text);
  padding: 12px 18px;
  border-radius: 18px;
  border-top-right-radius: 6px;
  white-space: pre-wrap;
  line-height: 1.65;
  border: 1px solid var(--v-border);
}

.vault-msg-user-bubble p {
  margin: 0 0 8px 0;
}
.vault-msg-user-bubble p:last-child {
  margin-bottom: 0;
}

/* Assistant Answer Container */
.vault-msg-assistant {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.vault-msg-assistant-header {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--v-text-secondary);
}

.vault-avatar-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  flex-shrink: 0;
}

/* Thinking / Reasoning Accordion */
.vault-thinking {
  background: var(--v-bg-thinking);
  border: 1px solid var(--v-border);
  border-radius: 12px;
  padding: 10px 14px;
  margin-bottom: 6px;
  font-size: 14px;
  color: var(--v-text-secondary);
}

.vault-thinking > summary {
  cursor: pointer;
  font-weight: 600;
  color: var(--v-text-secondary);
  user-select: none;
  list-style: none;
  display: flex;
  align-items: center;
  gap: 6px;
}

.vault-thinking > summary::before {
  content: "▸";
  display: inline-block;
  transition: transform 0.15s ease;
}

.vault-thinking[open] > summary::before {
  transform: rotate(90deg);
}

.vault-thinking-body {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--v-border);
  font-size: 13.5px;
  line-height: 1.65;
}

/* Prose / Markdown Body */
.vault-prose {
  color: var(--v-text);
  min-width: 0;
}

.vault-prose > *:first-child {
  margin-top: 0 !important;
}

.vault-prose > *:last-child {
  margin-bottom: 0 !important;
}

.vault-prose h1,
.vault-prose h2,
.vault-prose h3,
.vault-prose h4,
.vault-prose h5,
.vault-prose h6 {
  color: var(--v-text);
  font-weight: 650;
  line-height: 1.38;
  margin-top: 1.45em;
  margin-bottom: 0.6em;
  scroll-margin-top: 24px;
}

.vault-prose h1 { font-size: 1.55em; padding-bottom: 0.3em; border-bottom: 1px solid var(--v-border); }
.vault-prose h2 { font-size: 1.32em; padding-bottom: 0.22em; border-bottom: 1px solid var(--v-border); }
.vault-prose h3 { font-size: 1.15em; }
.vault-prose h4 { font-size: 1.03em; }

.vault-prose p {
  margin: 0.75em 0;
}

.vault-prose a {
  color: var(--v-link);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.vault-prose strong,
.vault-prose b {
  font-weight: 650;
  color: var(--v-text);
}

.vault-prose ul,
.vault-prose ol {
  margin: 0.75em 0;
  padding-left: 1.65em;
}

.vault-prose ul { list-style-type: disc; }
.vault-prose ul ul { list-style-type: circle; }
.vault-prose ol { list-style-type: decimal; }

.vault-prose li {
  margin: 0.35em 0;
}

.vault-prose li > p {
  margin: 0.3em 0;
}

.vault-prose blockquote {
  margin: 1em 0;
  padding: 0.75em 1.1em;
  border-left: 3.5px solid var(--v-accent);
  background: var(--v-bg-blockquote);
  border-radius: 0 8px 8px 0;
  color: var(--v-text-secondary);
}

.vault-prose hr {
  border: none;
  border-top: 1px solid var(--v-border);
  margin: 1.5em 0;
}

/* Inline Code (both semantic <code> and ChatGPT 2026 [data-markdown-copy="inline-code"]) */
.vault-prose :not(pre):not([data-code-block-source]) > code,
.vault-prose [data-markdown-copy="inline-code"] {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 0.875em;
  background: var(--v-bg-inline-code);
  padding: 0.14em 0.44em;
  border-radius: 6px;
  color: var(--v-text);
  font-weight: 450;
  white-space: break-spaces;
}

/* Code Blocks (normalized .vault-code-block) */
.vault-code-block {
  margin: 1.15em 0;
  border-radius: 12px;
  border: 1px solid var(--v-border);
  background: var(--v-bg-code);
  overflow: hidden;
}

.vault-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 14px;
  background: var(--v-bg-code-header);
  border-bottom: 1px solid var(--v-border);
  font-size: 12.5px;
  color: var(--v-text-secondary);
  user-select: none;
}

.vault-code-lang {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-weight: 600;
}

.vault-code-lang::before {
  content: "</>";
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  opacity: 0.78;
}

.vault-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  border: 1px solid transparent;
  color: var(--v-text-secondary);
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 6px;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}

.vault-copy-btn:hover {
  background: var(--v-border);
  color: var(--v-text);
}

.vault-code-block pre,
.vault-prose pre {
  margin: 0;
  padding: 14px 16px;
  overflow-x: auto;
  background: var(--v-bg-code);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
  font-size: 13.5px;
  line-height: 1.65;
  tab-size: 2;
  white-space: pre;
}

.vault-prose > pre {
  border-radius: 12px;
  border: 1px solid var(--v-border);
  margin: 1.15em 0;
}

.vault-prose pre code {
  background: transparent !important;
  padding: 0 !important;
  border-radius: 0 !important;
  font-family: inherit !important;
  font-size: inherit;
  color: var(--v-text);
  white-space: pre !important;
  display: block;
}

/* Backwards-compatible rendering for already-saved ChatGPT 2026 [data-markdown-copy="code-block"] cards */
.vault-prose [data-markdown-copy="code-block"] {
  display: block;
  margin: 1.15em 0;
  border-radius: 12px;
  border: 1px solid var(--v-border);
  background: var(--v-bg-code);
  overflow: hidden;
}

.vault-prose [data-markdown-copy="code-block"]::before {
  content: "</>  " attr(data-language);
  display: block;
  padding: 8px 14px;
  background: var(--v-bg-code-header);
  border-bottom: 1px solid var(--v-border);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--v-text-secondary);
}

.vault-prose [data-markdown-copy="code-block"][data-language="plaintext"]::before,
.vault-prose [data-markdown-copy="code-block"][data-language="text"]::before,
.vault-prose [data-markdown-copy="code-block"]:not([data-language])::before {
  content: "</>  纯文本";
}

.vault-prose [data-markdown-copy="code-block"] [data-code-block-source="true"] {
  display: block;
  padding: 14px 16px;
  overflow-x: auto;
  background: var(--v-bg-code);
  white-space: pre !important;
}

.vault-prose [data-markdown-copy="code-block"] code {
  display: block !important;
  background: transparent !important;
  padding: 0 !important;
  border-radius: 0 !important;
  white-space: pre !important;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace !important;
  font-size: 13.5px !important;
  line-height: 1.65 !important;
  color: var(--v-text) !important;
  tab-size: 2;
}

/* Syntax Highlighting (Highlight.js + Prism compatibility) */
.hljs-keyword, .hljs-selector-tag, .hljs-subst, .token.keyword { color: var(--hl-keyword); }
.hljs-string, .hljs-doctag, .hljs-regexp, .token.string { color: var(--hl-string); }
.hljs-comment, .hljs-quote, .token.comment { color: var(--hl-comment); font-style: italic; }
.hljs-number, .hljs-literal, .hljs-variable, .hljs-template-variable, .token.number, .token.boolean { color: var(--hl-number); }
.hljs-title, .hljs-section, .hljs-selector-id, .token.function, .token.class-name { color: var(--hl-title); }
.hljs-attr, .hljs-attribute, .hljs-property, .token.attr-name, .token.property { color: var(--hl-attr); }
.hljs-built_in, .hljs-builtin-name, .hljs-type, .token.builtin { color: var(--hl-built-in); }
.hljs-tag, .hljs-name, .token.tag { color: var(--hl-tag); }

/* Tables */
.vault-table-wrap {
  width: 100%;
  overflow-x: auto;
  overflow-y: visible;
  height: auto !important;
  margin: 1.3em 0;
  border: 1px solid var(--v-border);
  border-radius: 10px;
  display: block;
}

.vault-prose table {
  width: 100%;
  height: auto !important;
  border-collapse: collapse;
  font-size: 14px;
  margin: 0;
}

.vault-prose th,
.vault-prose td {
  padding: 9px 14px;
  border-bottom: 1px solid var(--v-border);
  border-right: 1px solid var(--v-border);
  text-align: left;
  vertical-align: top;
}

.vault-prose th:last-child,
.vault-prose td:last-child {
  border-right: none;
}

.vault-prose tr:last-child td {
  border-bottom: none;
}

.vault-prose thead th {
  background: var(--v-bg-table-head);
  font-weight: 600;
  color: var(--v-text);
}

.vault-prose tbody tr:nth-child(even) {
  background: var(--v-bg-table-stripe);
}

/* KaTeX Math High-Fidelity Protection */
.vault-prose .katex-display {
  display: block;
  margin: 1.1em 0;
  padding: 6px 4px;
  overflow-x: auto;
  overflow-y: hidden;
  text-align: center;
}

.vault-prose .katex {
  font-size: 1.08em;
  line-height: 1.2;
  cursor: pointer;
  border-radius: 4px;
  transition: background 0.15s;
}

.vault-prose .katex:hover {
  background: var(--v-accent-soft);
}

/* Prevent double-rendering if MathML fallback ever leaks */
.vault-prose .katex-mathml {
  position: absolute !important;
  clip: rect(1px, 1px, 1px, 1px) !important;
  padding: 0 !important;
  border: 0 !important;
  height: 1px !important;
  width: 1px !important;
  overflow: hidden !important;
}

/* Diagrams, Flowcharts, SVG & Images */
.vault-diagram-wrap {
  margin: 1.4em 0;
  padding: 20px 16px;
  border: 1px solid var(--v-border);
  border-radius: 12px;
  background: var(--v-bg-diagram);
  overflow-x: auto;
  overflow-y: visible;
  height: auto !important;
  max-height: none !important;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  cursor: zoom-in;
}

.vault-diagram-wrap.vault-diagram-light-canvas {
  background: #ffffff;
  color: #111827;
}

.vault-diagram-wrap.vault-diagram-dark-canvas {
  background: #18181b;
  color: #f4f4f5;
}

.vault-diagram-wrap svg {
  max-width: 100%;
  height: auto !important;
  max-height: none !important;
  display: block;
  overflow: visible;
}

/* Hide screen-reader-only helper headings captured from ChatGPT (e.g. "你说：" / "ChatGPT 说：") */
.vault-prose .sr-only {
  display: none !important;
}

/* Guard against leftover fixed heights or overflow clipping on generic prose containers */
.vault-prose > div,
.vault-prose [data-turn-transcript] {
  height: auto !important;
  max-height: none !important;
  overflow: visible !important;
}

.vault-widget-frame {
  display: block;
  width: 100%;
  border: 1px solid var(--v-border);
  border-radius: 12px;
  background: #ffffff;
  margin: 1.1em 0;
}

.vault-inline-widget {
  margin: 1.1em 0;
  padding: 12px;
  border: 1px solid var(--v-border);
  border-radius: 12px;
  background: #ffffff;
  overflow-x: auto;
}

.vault-prose img {
  max-width: 100%;
  height: auto;
  border-radius: 10px;
  border: 1px solid var(--v-border);
  margin: 0.75em 0;
  display: block;
  cursor: zoom-in;
}

.vault-prose img[data-vault-icon="1"] {
  display: inline-block;
  width: 14px;
  height: 14px;
  margin: 0 4px 0 0;
  border: none;
  border-radius: 3px;
  vertical-align: -2px;
  cursor: default;
}

/* Yuque-style Callout Highlight Blocks */
.vault-callout {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 16px;
  margin: 1.1em 0;
  border-radius: 10px;
  border: 1px solid var(--v-border);
  background: var(--v-bg-blockquote);
  line-height: 1.65;
}
.vault-callout[data-callout="info"] {
  background: rgba(59, 130, 246, 0.08);
  border-color: rgba(59, 130, 246, 0.28);
}
.vault-callout[data-callout="tip"] {
  background: rgba(16, 163, 127, 0.09);
  border-color: rgba(16, 163, 127, 0.3);
}
.vault-callout[data-callout="warn"] {
  background: rgba(245, 158, 11, 0.1);
  border-color: rgba(245, 158, 11, 0.34);
}
.vault-callout[data-callout="danger"] {
  background: rgba(239, 68, 68, 0.09);
  border-color: rgba(239, 68, 68, 0.3);
}
.vault-callout-icon {
  font-size: 16px;
  line-height: 1.5;
  flex-shrink: 0;
  user-select: none;
}
.vault-callout-body {
  flex: 1;
  min-width: 0;
}
.vault-callout-body > p:first-child { margin-top: 0; }
.vault-callout-body > p:last-child { margin-bottom: 0; }

/* Todo / Task Checklist */
.vault-todo-list {
  list-style: none !important;
  padding-left: 4px !important;
  margin: 0.75em 0;
}
.vault-todo-item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 0.4em 0;
}
.vault-todo-item input[type="checkbox"] {
  margin-top: 6px;
  width: 15px;
  height: 15px;
  accent-color: var(--v-accent);
  cursor: pointer;
  flex-shrink: 0;
}
.vault-todo-item.done > .vault-todo-text {
  text-decoration: line-through;
  color: var(--v-text-muted);
}
.vault-todo-text {
  flex: 1;
  min-width: 0;
}

/* Text Highlighter Mark */
.vault-prose mark {
  padding: 0.08em 0.25em;
  border-radius: 4px;
  color: inherit;
}

/* Editable Mermaid Diagram Card Toolbar */
.vault-mermaid-card {
  position: relative;
}
.vault-mermaid-card:hover .vault-card-actions {
  opacity: 1;
}
.vault-card-actions {
  position: absolute;
  top: 8px;
  right: 10px;
  display: flex;
  gap: 5px;
  opacity: 0;
  transition: opacity 0.15s;
  z-index: 5;
}
.vault-card-act-btn {
  border: 1px solid var(--v-border-strong);
  background: var(--v-bg);
  color: var(--v-text);
  font-size: 11.5px;
  padding: 3px 8px;
  border-radius: 6px;
  cursor: pointer;
  box-shadow: var(--v-shadow);
}
.vault-card-act-btn:hover {
  border-color: var(--v-accent);
  color: var(--v-accent);
}

/* Citation badges */
.vault-prose a[data-vault-citation="1"] {
  display: inline-flex;
  align-items: center;
  font-size: 11.5px;
  padding: 1px 7px;
  margin: 0 2px;
  border-radius: 999px;
  background: var(--v-bg-inline-code);
  color: var(--v-text-secondary);
  text-decoration: none;
  vertical-align: middle;
}

.vault-prose a[data-vault-citation="1"]:hover {
  background: var(--v-accent-soft);
  color: var(--v-accent);
}

/* Lightbox modal for zooming diagrams & images */
.vault-lightbox {
  position: fixed;
  inset: 0;
  z-index: 99999;
  background: rgba(0, 0, 0, 0.82);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 28px;
  cursor: zoom-out;
}

.vault-lightbox-inner {
  max-width: 94vw;
  max-height: 92vh;
  overflow: auto;
  background: var(--v-bg-diagram);
  border-radius: 14px;
  padding: 18px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
  cursor: default;
}

.vault-lightbox-inner img,
.vault-lightbox-inner svg {
  max-width: 88vw;
  max-height: 84vh;
  width: auto;
  height: auto;
  display: block;
}
`;
