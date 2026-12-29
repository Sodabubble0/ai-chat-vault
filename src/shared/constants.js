export const PLATFORMS = {
  chatgpt: {
    id: 'chatgpt',
    name: 'ChatGPT',
    shortName: 'GPT',
    color: '#10a37f',
    bgLight: '#e6f7f2',
    bgDark: 'rgba(16, 163, 127, 0.18)',
    hosts: ['chatgpt.com', 'chat.openai.com'],
    url: 'https://chatgpt.com/'
  },
  deepseek: {
    id: 'deepseek',
    name: 'DeepSeek',
    shortName: 'DS',
    color: '#4d6bfe',
    bgLight: '#edf1ff',
    bgDark: 'rgba(77, 107, 254, 0.2)',
    hosts: ['chat.deepseek.com'],
    url: 'https://chat.deepseek.com/'
  },
  claude: {
    id: 'claude',
    name: 'Claude',
    shortName: 'CL',
    color: '#d97757',
    bgLight: '#fdf1ec',
    bgDark: 'rgba(217, 119, 87, 0.2)',
    hosts: ['claude.ai'],
    url: 'https://claude.ai/'
  },
  gemini: {
    id: 'gemini',
    name: 'Gemini',
    shortName: 'GM',
    color: '#4285f4',
    bgLight: '#ebf3fe',
    bgDark: 'rgba(66, 133, 244, 0.2)',
    hosts: ['gemini.google.com'],
    url: 'https://gemini.google.com/'
  },
  other: {
    id: 'other',
    name: '其他 AI',
    shortName: 'AI',
    color: '#6b7280',
    bgLight: '#f3f4f6',
    bgDark: 'rgba(107, 114, 128, 0.2)',
    hosts: [],
    url: ''
  }
};

export const MSG = {
  SAVE_FAVORITE: 'VAULT_SAVE_FAVORITE',
  UPDATE_FAVORITE: 'VAULT_UPDATE_FAVORITE',
  DELETE_FAVORITE: 'VAULT_DELETE_FAVORITE',
  GET_FAVORITE_BY_KEY: 'VAULT_GET_FAVORITE_BY_KEY',
  GET_SAVED_KEYS: 'VAULT_GET_SAVED_KEYS',
  LIST_FAVORITES: 'VAULT_LIST_FAVORITES',
  FETCH_IMAGE_DATA_URL: 'VAULT_FETCH_IMAGE_DATA_URL',
  CAPTURE_VISIBLE_TAB: 'VAULT_CAPTURE_VISIBLE_TAB',
  OPEN_LIBRARY: 'VAULT_OPEN_LIBRARY',
  CAPTURE_CONVERSATION: 'VAULT_CAPTURE_CONVERSATION',
  CAPTURE_LATEST_TURN: 'VAULT_CAPTURE_LATEST_TURN',
  GET_PAGE_STATUS: 'VAULT_GET_PAGE_STATUS',
  RESCAN_PAGE: 'VAULT_RESCAN_PAGE',
  GET_PAGE_DIAGNOSTICS: 'VAULT_GET_PAGE_DIAGNOSTICS'
};

export const DEFAULT_FOLDER = '默认收藏';

export const DEFAULT_SETTINGS = {
  theme: 'auto', // 'auto' | 'light' | 'dark'
  defaultMode: 'qa', // 'qa' | 'answer'
  defaultFolder: DEFAULT_FOLDER
};

export function getPlatformInfo(id) {
  return PLATFORMS[id] || PLATFORMS.other;
}

export function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function sanitizeFilename(name) {
  return (name || 'ai-favorite')
    .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80) || 'ai-favorite';
}
