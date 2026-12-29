/**
 * Offline interactive modals for:
 * 1) LaTeX Math Formula Editor (powered by local assets/katex/katex.min.js)
 * 2) Mermaid Markdown Diagram Editor (powered by local assets/mermaid/mermaid.min.js)
 * 3) Insert Table Dialog
 */

const MERMAID_TEMPLATES = {
  flowchart: `flowchart TD
    A["已有工作与基线分析"] --> B["发现核心瓶颈"]
    B --> C["提出改进方法"]
    C --> D["实验验证 1：消融实验"]
    C --> E["实验验证 2：对比基线"]
    D --> F["结论与下一步计划"]
    E --> F`,
  sequence: `sequenceDiagram
    participant U as 用户
    participant A as Meta Agent
    participant T as Task Agent
    U->>A: 提交优化任务
    A->>T: 下发策略与参数
    T-->>A: 返回测试覆盖率反馈
    A->>A: 评估并自进化改进策略
    A-->>U: 输出最终优化结果`,
  mindmap: `mindmap
  root(("个人知识库"))
    研究背景
      问题定义
      现有不足
    核心方法
      架构设计
      算法创新
    实验设计
      数据集与基线
      评估指标`,
  class: `classDiagram
    class Agent {
      +String name
      +run(task)
      +evaluate()
    }
    class MetaAgent {
      +evolve(agent)
    }
    class TaskAgent {
      +execute(prompt)
    }
    Agent <|-- MetaAgent
    Agent <|-- TaskAgent`,
  state: `stateDiagram-v2
    [*] --> 初始化
    初始化 --> 执行测试
    执行测试 --> 分析反馈
    分析反馈 --> 自我改进 : 未达标
    自我改进 --> 执行测试
    分析反馈 --> [*] : 达到目标`
};

let mermaidInitialized = false;
let mermaidRenderCounter = 0;

function ensureMermaidInit() {
  if (mermaidInitialized) return true;
  if (typeof window.mermaid === 'undefined') return false;
  try {
    window.mermaid.initialize({
      startOnLoad: false,
      theme: 'default',
      securityLevel: 'loose',
      fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif'
    });
    mermaidInitialized = true;
    return true;
  } catch (err) {
    console.warn('[Mermaid] init error:', err);
    return false;
  }
}

export function initEditorModals() {
  // ==================== 1. LaTeX Math Editor Modal ====================
  const mathModal = document.getElementById('mathModal');
  const mathTexInput = document.getElementById('mathTexInput');
  const mathPreviewBox = document.getElementById('mathPreviewBox');
  const confirmMathBtn = document.getElementById('confirmMathBtn');
  const cancelMathBtn = document.getElementById('cancelMathBtn');
  const closeMathModalBtn = document.getElementById('closeMathModalBtn');
  const mathModeRadios = Array.from(document.querySelectorAll('input[name="mathDisplayMode"]'));

  let mathCallback = null;

  function getMathDisplayMode() {
    const checked = mathModeRadios.find((r) => r.checked);
    return checked ? checked.value : 'block';
  }

  function renderMathPreview() {
    const tex = mathTexInput.value.trim();
    if (!tex) {
      mathPreviewBox.innerHTML = '<span class="muted-hint">在上方输入 LaTeX 公式源码即可实时预览</span>';
      return { ok: false, html: '' };
    }
    if (typeof window.katex === 'undefined') {
      mathPreviewBox.innerHTML = '<span class="preview-error">离线 KaTeX 引擎未加载</span>';
      return { ok: false, html: '' };
    }
    try {
      const displayMode = getMathDisplayMode() === 'block';
      const html = window.katex.renderToString(tex, {
        displayMode,
        throwOnError: false,
        strict: false
      });
      mathPreviewBox.innerHTML = html;
      return { ok: true, html, tex, displayMode };
    } catch (err) {
      mathPreviewBox.innerHTML = `<div class="preview-error">${err.message || err}</div>`;
      return { ok: false, html: '' };
    }
  }

  mathTexInput.addEventListener('input', renderMathPreview);
  mathModeRadios.forEach((r) => r.addEventListener('change', renderMathPreview));

  mathModal.querySelectorAll('.math-snippets .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const snippet = btn.dataset.tex || '';
      const start = mathTexInput.selectionStart || 0;
      const end = mathTexInput.selectionEnd || 0;
      const val = mathTexInput.value;
      mathTexInput.value = val.slice(0, start) + snippet + val.slice(end);
      mathTexInput.focus();
      mathTexInput.setSelectionRange(start + snippet.length, start + snippet.length);
      renderMathPreview();
    });
  });

  function closeMathModal() {
    mathModal.style.display = 'none';
    mathCallback = null;
  }

  cancelMathBtn.addEventListener('click', closeMathModal);
  closeMathModalBtn.addEventListener('click', closeMathModal);
  mathModal.addEventListener('click', (e) => {
    if (e.target === mathModal) closeMathModal();
  });

  confirmMathBtn.addEventListener('click', () => {
    const res = renderMathPreview();
    if (!res.ok) return;
    const cb = mathCallback;
    closeMathModal();
    if (cb) cb(res);
  });

  function openMathModal({ initialTex = '', displayMode = true, onConfirm }) {
    mathCallback = onConfirm;
    mathTexInput.value = initialTex || '';
    const targetVal = displayMode ? 'block' : 'inline';
    mathModeRadios.forEach((r) => {
      r.checked = r.value === targetVal;
    });
    mathModal.style.display = 'flex';
    renderMathPreview();
    setTimeout(() => mathTexInput.focus(), 40);
  }

  // ==================== 2. Mermaid Markdown Diagram Modal ====================
  const mermaidModal = document.getElementById('mermaidModal');
  const mermaidCodeInput = document.getElementById('mermaidCodeInput');
  const mermaidPreviewBox = document.getElementById('mermaidPreviewBox');
  const confirmMermaidBtn = document.getElementById('confirmMermaidBtn');
  const cancelMermaidBtn = document.getElementById('cancelMermaidBtn');
  const closeMermaidModalBtn = document.getElementById('closeMermaidModalBtn');

  let mermaidCallback = null;
  let lastValidMermaidSvg = '';
  let mermaidTimer = null;

  async function renderMermaidPreview() {
    const code = mermaidCodeInput.value.trim();
    if (!code) {
      lastValidMermaidSvg = '';
      mermaidPreviewBox.innerHTML = '<span class="muted-hint">在左侧输入 Mermaid 代码，右侧实时预览</span>';
      return { ok: false };
    }
    if (!ensureMermaidInit()) {
      mermaidPreviewBox.innerHTML = '<span class="preview-error">离线 Mermaid 引擎未加载</span>';
      return { ok: false };
    }
    try {
      const renderId = `vault_mmd_${Date.now()}_${++mermaidRenderCounter}`;
      const { svg } = await window.mermaid.render(renderId, code);
      lastValidMermaidSvg = svg;
      mermaidPreviewBox.innerHTML = svg;
      return { ok: true, svg, code };
    } catch (err) {
      lastValidMermaidSvg = '';
      mermaidPreviewBox.innerHTML = `<div class="preview-error">语法有误，请检查 Mermaid 代码：\n${err?.message || err}</div>`;
      return { ok: false };
    }
  }

  mermaidCodeInput.addEventListener('input', () => {
    clearTimeout(mermaidTimer);
    mermaidTimer = setTimeout(renderMermaidPreview, 240);
  });

  mermaidModal.querySelectorAll('.mermaid-templates-row .chip-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tpl = MERMAID_TEMPLATES[btn.dataset.tpl];
      if (!tpl) return;
      mermaidCodeInput.value = tpl;
      renderMermaidPreview();
    });
  });

  function closeMermaidModal() {
    mermaidModal.style.display = 'none';
    mermaidCallback = null;
  }

  cancelMermaidBtn.addEventListener('click', closeMermaidModal);
  closeMermaidModalBtn.addEventListener('click', closeMermaidModal);
  mermaidModal.addEventListener('click', (e) => {
    if (e.target === mermaidModal) closeMermaidModal();
  });

  confirmMermaidBtn.addEventListener('click', async () => {
    const res = await renderMermaidPreview();
    if (!res.ok || !lastValidMermaidSvg) return;
    const cb = mermaidCallback;
    closeMermaidModal();
    if (cb) cb({ svg: res.svg, code: res.code });
  });

  function openMermaidModal({ initialCode = '', onConfirm }) {
    mermaidCallback = onConfirm;
    mermaidCodeInput.value = initialCode && initialCode.trim() ? initialCode : MERMAID_TEMPLATES.flowchart;
    mermaidModal.style.display = 'flex';
    renderMermaidPreview();
    setTimeout(() => mermaidCodeInput.focus(), 40);
  }

  // ==================== 3. Insert Table Modal ====================
  const tableModal = document.getElementById('tableModal');
  const tableRowsInput = document.getElementById('tableRowsInput');
  const tableColsInput = document.getElementById('tableColsInput');
  const confirmTableBtn = document.getElementById('confirmTableBtn');
  const cancelTableBtn = document.getElementById('cancelTableBtn');
  const closeTableModalBtn = document.getElementById('closeTableModalBtn');

  let tableCallback = null;

  function closeTableModal() {
    tableModal.style.display = 'none';
    tableCallback = null;
  }

  cancelTableBtn.addEventListener('click', closeTableModal);
  closeTableModalBtn.addEventListener('click', closeTableModal);
  tableModal.addEventListener('click', (e) => {
    if (e.target === tableModal) closeTableModal();
  });

  confirmTableBtn.addEventListener('click', () => {
    const rows = Math.max(2, Math.min(20, parseInt(tableRowsInput.value, 10) || 4));
    const cols = Math.max(1, Math.min(10, parseInt(tableColsInput.value, 10) || 3));
    const cb = tableCallback;
    closeTableModal();
    if (cb) cb({ rows, cols });
  });

  function openTableModal({ onConfirm }) {
    tableCallback = onConfirm;
    tableModal.style.display = 'flex';
  }

  return {
    openMathModal,
    openMermaidModal,
    openTableModal
  };
}
