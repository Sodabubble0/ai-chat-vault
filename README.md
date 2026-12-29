# AI Chat Vault

<p align="center">
  <strong>English</strong> | <a href="./README_zh.md">简体中文</a>
</p>

[![Chrome / Edge](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3-10a37f?style=flat-square)](https://developer.chrome.com/docs/extensions/mv3/)
[![Zero Build](https://img.shields.io/badge/Build-Zero%20Dependency-4f46e5?style=flat-square)](#installation-chrome--edge)
[![Offline First](https://img.shields.io/badge/Storage-Local%20%26%20Offline-0ea5e9?style=flat-square)](#custom-local-storage-folder-windows-native-bridge)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](./LICENSE)

A **zero-build, local-first Chrome & Edge extension** that saves high-fidelity Q&A pairs from **ChatGPT, DeepSeek, Claude, and Gemini** directly to your local disk—preserving **LaTeX math formulas, Mermaid flowcharts/diagrams, SVG/Canvas visuals, images, tables, and syntax-highlighted code**—paired with a built-in **Yuque-style personal knowledge base & rich-text notebook**.

---

## Why AI Chat Vault?

Copying useful answers out of web AI chats usually breaks formatting: LaTeX equations turn into garbled text, Mermaid diagrams disappear, signed image URLs expire after a few hours, and syntax highlighting is lost.

**AI Chat Vault** captures the exact rendered DOM, embeds offline KaTeX fonts and Base64 assets, and turns your saved chats into an editable, searchable local notebook.

---

## Key Features

### 1. High-Fidelity Multi-AI Capture
- **Q&A Pairs by Default**: Click **「☆ Save」** beneath any assistant response to save both your prompt and the AI's answer together (or open the `▾` dropdown to save only the answer or the entire conversation).
- **Multi-Platform Support**: Deeply adapted for **ChatGPT** (`chatgpt.com`, including Projects & native Mermaid diagrams), with built-in adapters for **DeepSeek**, **Claude**, and **Gemini**.
- **LaTeX Math Formulas**: Preserves rendered KaTeX output with bundled offline CSS and all 20 WOFF2 math fonts; click any equation in Read Mode to copy its raw LaTeX source.
- **Flowcharts, Diagrams & SVGs**: Captures native ChatGPT Mermaid SVGs, inline SVGs, Shadow DOM visuals, and sandboxed iframe widgets (with recursive nested-iframe relay and multi-slice screenshot fallback), with click-to-zoom lightbox preview.
- **Permanent Media & Code**: Converts `<canvas>` elements to PNG and external/signed images to Base64 Data URIs; preserves code blocks with syntax highlighting, tables, and collapsible reasoning/thinking blocks.

### 2. Local Knowledge Base & Rich-Text Notebook
- **Three-Pane Workspace**:
  - **Left Directory Tree**: Multi-level nested folders, blank personal notes, document moving, full-text search (`Ctrl+J`, including titles, notes, tags, and LaTeX source), platform/feature filters, and live word count.
  - **Read Mode by Default + One-Click Edit**: Prevents accidental edits while reviewing (todo checkboxes remain clickable in Read Mode). Click **Edit** to reveal a full formatting toolbar: headings (`H1`–`H4`), bold/italic/underline/strikethrough/inline code, text colors, multi-color highlighter, bullet/numbered lists, todo checklists, blockquotes, callout boxes, tables with row/column controls, and direct clipboard image paste (`Ctrl+V`).
  - **Markdown Shortcuts & `/` Slash Menu**: Type `# `, `- `, `1. `, `[] `, `> `, `---` at line start to format instantly, or type `/` to open the quick-insert menu.
  - **Offline LaTeX & Mermaid Editors**: Powered by bundled offline `katex.min.js` and `mermaid.min.js`. Insert new equations/diagrams or **double-click any existing formula or Mermaid card** to edit live offline (includes flowchart, sequence, mindmap, class, and state diagram templates).
  - **Original Snapshot Protection**: Automatically keeps the original captured AI messages so you can restore the unedited version at any time.
  - **Live Outline (TOC)**: Auto-updates while editing and highlights the active section as you scroll.

### 3. Custom Local Storage Path (Windows Native Bridge)
- **Store on Any Drive (e.g. `D:\` or `E:\`) Without Re-Prompting**:
  - Run the one-click installer (`install-native-bridge.bat`) once to register a lightweight Python Native Messaging host under `HKCU` (no administrator privileges, no background server daemon).
  - Choose any local directory (e.g. `D:\AI-Vault`). Saved notes and standalone `.html` exports are written directly there—no browser restart permission prompts:
    ```text
    D:\AI-Vault\
    ├── html\           # Standalone offline .html files (double-click to view in any browser)
    └── .vault-data\    # Multi-level folder tree (tree.json), index, and structured items
    ```
- **Flexible Export & Backup**: Export any note as a self-contained single-file `.html` (with inlined KaTeX fonts & interactive scripts), Markdown (`.md`), Print/PDF, or full JSON library backup/restore.

---

## Installation (Chrome / Edge)

No Node.js or build step required—load the folder directly:

### Step 1: Load the Unpacked Extension
1. Clone this repository or download and unzip the latest release from **Releases**.
2. **Chrome**: Open `chrome://extensions/` → enable **Developer mode** → click **Load unpacked** → select the repository root folder (containing `manifest.json`).
   **Edge**: Open `edge://extensions/` → enable **Developer mode** → click **Load unpacked** → select the repository root folder.
3. Pin **AI Chat Vault** to your browser toolbar for quick access.

### Step 2: Configure Custom Local Folder (Optional, Recommended on Windows)
> Requires Python 3 installed on Windows 10/11.
1. Double-click **`install-native-bridge.bat`** in the project root (automatically detects your Chrome/Edge extension ID and registers the host under `HKCU`, no admin rights needed).
2. Reload the extension once on `chrome://extensions/` (or `edge://extensions/`).
3. Click the extension icon → **Storage Settings**, then type or browse to your preferred folder (e.g. `D:\AI-Vault`). Any existing items stored in the browser will be migrated automatically.

### Step 3: Start Capturing & Taking Notes
- Refresh your open ChatGPT / DeepSeek / Claude / Gemini tab and click **「☆ Save ▾」** below any response.
- Click the toolbar icon or press **`Alt + Shift + V`** anytime to open your local knowledge base.

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Alt + Shift + V` | Open or focus the local knowledge base |
| `Ctrl + J` | Focus the sidebar full-text search |
| `Ctrl + S` | Save changes immediately in Edit Mode |
| `Ctrl + B` / `I` / `U` / `E` | Bold / Italic / Underline / Inline code |
| `/` (in Edit Mode) | Open the quick-insert slash command menu |

---

## Project Structure

```text
ai-chat-vault/
├── manifest.json                 # Chrome / Edge Manifest V3 configuration
├── LICENSE                       # MIT License
├── README.md                     # English documentation
├── README_zh.md                  # Simplified Chinese documentation
├── install-native-bridge.bat     # Windows one-click Native Messaging installer
├── native-host/
│   ├── host.py                   # Python Native Messaging disk bridge (chunked reads, tree storage)
│   └── install_host.py           # Auto-discovers Chrome/Edge extension ID and registers HKCU
├── assets/
│   ├── icons/                    # Extension icons (16 / 48 / 128)
│   ├── katex/                    # Offline KaTeX CSS, JS, and 20 WOFF2 fonts
│   └── mermaid/                  # Offline Mermaid diagram engine
└── src/
    ├── shared/                   # Unified storage router, IndexedDB, Native Bridge, render CSS, HTML exporter
    ├── content/                  # Multi-AI adapters, DOM capture engine, nested-iframe bridge, injected UI
    ├── background/               # Manifest V3 Service Worker
    ├── popup/                    # Toolbar popup UI
    └── library/                  # Three-pane knowledge base, WYSIWYG editor, offline LaTeX & Mermaid modals
```

---

## Privacy & Permissions

- **100% Local**: No analytics, no telemetry, and no remote servers. All captured conversations and notes stay strictly on your own machine.
- **Permissions**:
  - `nativeMessaging`: Used solely to communicate with the local `host.py` script that you explicitly register for custom folder storage.
  - `tabs` & `<all_urls>`: Used to support nested sandboxed diagram iframes and visual fallback capture when saving a response; no page content is ever collected in the background or sent externally.

---

## License

Licensed under the [MIT License](./LICENSE). Issues and pull requests are welcome!
