# AI Chat Vault（AI 对话收藏馆 & 本地个人知识库）

[![Manifest V3](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3-10a37f?style=flat-square)](https://developer.chrome.com/docs/extensions/mv3/)
[![Zero Build](https://img.shields.io/badge/Build-Zero%20Dependency-4f46e5?style=flat-square)](#安装与使用chrome--edge-通用)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](./LICENSE)

一款专为 **Chrome / Edge** 设计的**零构建、纯本地离线**浏览器插件：一键高保真收藏 **ChatGPT / DeepSeek / Claude / Gemini** 的精彩问答对，并内置 **类「语雀文档」个人知识库笔记本**，支持自由编辑、荧光高亮、离线编辑 **LaTeX 数学公式** 与 **Mermaid 流程图**，并可通过 Native Messaging 将收藏数据直接保存到自定义本地硬盘目录（如 D 盘 / E 盘），重启浏览器无需重复授权。

---

## 核心特性

### 1. 像素级高保真抓取（解决普通复制痛点）
- **默认收藏「问答对」**：在 AI 回答下方点击 **「☆ 收藏」**，自动将你的提问与 AI 回答成对保存；点击右侧 `▾` 也可选择「仅收藏此条回答」或「收藏整篇对话」。
- **LaTeX 数学公式**：完整保留渲染结果并内置离线 KaTeX 样式与 20 个本地 WOFF2 字体，断网永不乱码；点击任意公式一键复制原始 LaTeX 源码。
- **流程图 / 框架图 / SVG**：完整支持 ChatGPT 原生 Mermaid 流程图及各类内联/沙箱图表（含双层沙箱 iframe 穿透与超长图分段高清截屏兜底），自动去除裁切边框，支持点击全屏灯箱放大。
- **Canvas 与临时签名图片**：`<canvas>` 固化为高清 PNG，网页有时效的图片自动转 Base64 永久保存，告别过期裂图。
- **代码块、表格与深度思考**：完整保留语法高亮与一键复制，保留表格与思考过程折叠块。

### 2. 类「语雀文档」本地个人知识库
- **三栏沉浸式工作台**：
  - **左侧多级目录树**：支持无限层级文件夹嵌套、折叠/展开、新建空白个人笔记、移动文档、快捷全文检索（`Ctrl+J`，支持搜索标题、正文、标签与 LaTeX 源码）、按平台/特征筛选及实时字数统计。
  - **默认「阅读模式」+ 一键「✎ 编辑」**：日常翻阅防误触（待办任务清单可直接勾选）；点击右上角「编辑」滑出语雀风格格式化工具栏（标题 H1~H4、加粗/斜体/下划线/删除线/行内代码、8 色文字色、7 色荧光笔高亮、列表、待办清单、引用、Callout 高亮提示块、表格增删行列、`Ctrl+V` 直接粘贴剪贴板截图）。
  - **Markdown 快捷输入 & `/` 命令面板**：行首输入 `# ` / `- ` / `1. ` / `[] ` / `> ` / `---` 自动转换，输入 `/` 呼出快捷插入菜单。
  - **离线 LaTeX & Mermaid 图表编辑器**：内置离线 `katex.min.js` 与 `mermaid.min.js`，支持新建或**双击已有公式/Mermaid 图表实时离线二次修改**（内置流程图、时序图、思维导图、类图、状态图 5 套模板）。
  - **AI 原版快照保护**：AI 收藏文档编辑时自动保留原始快照，随时支持 **「↺ 还原 AI 原版」**。
  - **右侧实时树形大纲（TOC）**：编辑时实时同步，滚动自动高亮当前章节，支持一键折叠左右栏。

### 3. 自定义本地硬盘存储路径（支持 D/E 盘 · 重启免授权）
- **Native Messaging 本地直存（Windows 推荐）**：
  - 双击运行目录中的 `安装本地存储桥接.bat`（基于系统 Python，无需管理员权限、零后台常驻进程、自动识别 Chrome 与 Edge 插件 ID）。
  - 选定电脑上任意目录（如 `D:\AI收藏` 或 `E:\知识库`）作为默认存储路径，重启浏览器**无需任何授权弹窗**，所有数据和自动生成的独立离线 `.html` 直接落盘：
    ```text
    D:\AI收藏\
    ├── html\           ← 每条笔记/收藏自动生成独立离线 .html，双击直接高保真查看
    └── .vault-data\    ← 知识库多级目录树 tree.json、索引与结构化文档数据
    ```
- **导出与备份**：支持单篇导出自包含 `.html`（含内联 KaTeX 字体与交互）、导出 Markdown、打印/另存 PDF，以及全库 JSON 一键备份与导入恢复。

---

## 安装与使用（Chrome / Edge 通用）

本项目为 **零构建原生 Manifest V3 架构**，无需安装 Node.js 或编译，下载后即可直接加载：

### 第一步：加载扩展程序
1. 下载本仓库代码（或从 Releases 下载 `.zip` 压缩包并解压到本地任意文件夹）。
2. **Chrome**：地址栏打开 `chrome://extensions/` → 开启右上角 **开发者模式** → 点击 **加载已解压的扩展程序** → 选择包含 `manifest.json` 的项目根目录。
   **Edge**：地址栏打开 `edge://extensions/` → 开启左侧 **开发人员模式** → 点击 **加载解压缩的扩展** → 选择项目根目录。
3. 建议将 **「AI 对话收藏馆」** 固定到浏览器工具栏。

### 第二步：配置自定义存储目录（可选，推荐设为 D/E 盘目录）
> 需本机已安装 Python 3（Windows 10/11）。
1. 双击项目根目录的 **`安装本地存储桥接.bat`**（自动扫描 Chrome / Edge 插件 ID 并写入当前用户注册表，无需管理员权限）。
2. 在扩展管理页点击本插件的 **刷新 ↻**。
3. 点击浏览器工具栏插件图标 → **「设到 D/E 盘」**（或在知识库左下角点击 **「存储设置」**），输入或点击 **「浏览...」** 选择你想保存的目录即可（原浏览器内已有收藏会自动迁移并清空 C 盘占用）。

### 第三步：开始使用
- **收藏对话**：打开 ChatGPT / DeepSeek / Claude / Gemini 对话页（首次安装后请刷新页面），点击任意回答底部的 **「☆ 收藏 ▾」**。
- **打开知识库**：点击工具栏插件图标，或直接按快捷键 **`Alt + Shift + V`**。

---

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Alt + Shift + V` | 全局打开 / 切换到本地 AI 个人知识库 |
| `Ctrl + J` | 知识库内快速聚焦全局搜索框 |
| `Ctrl + S` | 编辑模式下立即保存到本地硬盘 |
| `Ctrl + B` / `I` / `U` / `E` | 加粗 / 斜体 / 下划线 / 行内代码 |
| `/`（编辑区输入） | 唤起快捷插入菜单（Mermaid 图表、LaTeX 公式、表格、提示块等） |

---

## 项目目录结构

```text
ai-chat-vault/
├── manifest.json                 # Chrome / Edge Manifest V3 配置
├── LICENSE                       # MIT 开源协议
├── README.md                     # 项目说明文档
├── 安装本地存储桥接.bat          # Windows 一键注册 Native Messaging 桥接脚本
├── native-host/
│   ├── host.py                   # Python 本地直存宿主（二进制协议、分片读取、目录树）
│   └── install_host.py           # 自动发现 Chrome/Edge 插件 ID 并注册 HKCU
├── assets/
│   ├── icons/                    # 插件图标 (16 / 48 / 128)
│   ├── katex/                    # 离线 KaTeX CSS、JS 与 20 个 WOFF2 字体
│   └── mermaid/                  # 离线 Mermaid 矢量渲染引擎
└── src/
    ├── shared/                   # 统一存储路由、IndexedDB、Native Bridge、渲染样式、HTML 导出器
    ├── content/                  # 多平台适配器、高保真抓取引擎、跨沙箱子帧桥接、页面注入 UI
    ├── background/               # Manifest V3 Service Worker
    ├── popup/                    # 工具栏快捷弹窗
    └── library/                  # 类语雀三栏个人知识库、富文本编辑引擎、离线公式/图表弹窗
```

---

## 隐私与安全声明

- **100% 本地运行**：插件不包含任何第三方统计、追踪代码或远程后端服务，你的所有对话与笔记仅保存在你自己的电脑上。
- **权限说明**：
  - `nativeMessaging`：仅用于与用户主动注册的本地 `host.py` 通信，实现任意磁盘目录直存。
  - `tabs` / `<all_urls>`：仅用于兼容各类 AI 网页的多层沙箱 iframe 流程图抓取与兜底区域截屏，绝不在非操作时机读取或上传任何网页数据。

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源，欢迎提 Issue 与 Pull Request！
