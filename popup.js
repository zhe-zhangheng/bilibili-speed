const {
  settingsVersion: SETTINGS_VERSION,
  minSpeed: MIN_SPEED,
  maxSpeed: MAX_SPEED,
  defaultSpeed: DEFAULT_SPEED,
  speeds: DEFAULT_SPEEDS,
  shortcuts: DEFAULT_SHORTCUTS,
  migrateSettings
} = globalThis.BILIBILI_SPEED_DEFAULTS;
const MESSAGES = {
  en: {
    title: 'Bilibili Speed Settings', displaySpeeds: 'Display speeds',
    speedsPlaceholder: `Example: ${DEFAULT_SPEEDS.map(speed => speed.value).join(', ')}`,
    rangeHint: 'Supported range: 0.25 to 16.0',
    wheelHint: 'Hover over Speed and scroll to change playback speed',
    defaultSpeed: 'Default speed', shortcuts: 'Shortcuts', speedUp: 'Speed up',
    speedDown: 'Slow down', resetSpeed: 'Default speed', githubLabel: 'Open GitHub repository',
    languageLabel: '切换到中文', languageButton: '中', numpad: 'Numpad '
  },
  zh: {
    title: 'Bilibili 倍速设置', displaySpeeds: '显示倍速',
    speedsPlaceholder: '例如：0.5, 0.75, 1.0, 1.25, 1.5, 2.0',
    rangeHint: '支持 0.25 到 16.0 之间的倍速',
    wheelHint: '悬浮在【倍速】上滚动滚轮可以切换倍速',
    defaultSpeed: '默认倍速', shortcuts: '快捷键', speedUp: '加速',
    speedDown: '减速', resetSpeed: '默认倍速', githubLabel: '打开 GitHub 仓库',
    languageLabel: 'Switch to English', languageButton: 'EN', numpad: '小键盘 '
  }
};
let shortcuts = { ...DEFAULT_SHORTCUTS };
let currentLanguage = 'en';

function browserLanguage() {
  const language = chrome.i18n && chrome.i18n.getUILanguage ? chrome.i18n.getUILanguage() : navigator.language;
  return language.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}
function applyLanguage(language) {
  currentLanguage = language === 'zh' ? 'zh' : 'en';
  const messages = MESSAGES[currentLanguage];
  document.documentElement.lang = currentLanguage === 'zh' ? 'zh-CN' : 'en';
  document.title = messages.title;
  document.querySelectorAll('[data-i18n]').forEach(element => { element.textContent = messages[element.dataset.i18n]; });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(element => { element.placeholder = messages[element.dataset.i18nPlaceholder]; });
  document.querySelectorAll('[data-i18n-title]').forEach(element => { element.title = messages[element.dataset.i18nTitle]; });
  document.querySelectorAll('[data-i18n-aria]').forEach(element => { element.setAttribute('aria-label', messages[element.dataset.i18nAria]); });
  const toggle = document.getElementById('languageToggle');
  toggle.textContent = messages.languageButton;
  toggle.title = messages.languageLabel;
  toggle.setAttribute('aria-label', messages.languageLabel);
}

function formatSpeed(value) {
  const number = Number.parseFloat(value);
  return Number.isFinite(number) ? (number % 1 === 0 ? number.toFixed(1) : String(number)) : null;
}
function speedKey(value) { return Number.parseFloat(value).toFixed(2); }
function labelFor(key) { return key.replace('Numpad', MESSAGES[currentLanguage].numpad).replace('Add', '+').replace('Subtract', '-').replace('Multiply', '*'); }
function refreshShortcutLabels() {
  ['up', 'down', 'default'].forEach(name => {
    document.getElementById(`shortcut${name[0].toUpperCase()}${name.slice(1)}`).value = labelFor(shortcuts[name]);
  });
}
function normalizePopupSpeed(speed) {
  if (!speed || typeof speed !== 'object' || Array.isArray(speed)) return null;
  const value = formatSpeed(speed.value);
  if (!value || Number(value) < MIN_SPEED || Number(value) > MAX_SPEED) return null;
  return { value, label: typeof speed.label === 'string' && speed.label ? speed.label : `${value}x` };
}
function normalizePopupSpeeds(value, fallback = DEFAULT_SPEEDS) {
  if (!Array.isArray(value)) return fallback;
  const normalized = value.map(normalizePopupSpeed).filter(Boolean);
  return normalized.length ? normalized : fallback;
}
function normalizePopupShortcuts(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...DEFAULT_SHORTCUTS };
  return ['up', 'down', 'default'].reduce((result, name) => {
    result[name] = typeof value[name] === 'string' && value[name] ? value[name] : DEFAULT_SHORTCUTS[name];
    return result;
  }, { ...DEFAULT_SHORTCUTS });
}
function storageGet(keys) {
  return new Promise(resolve => {
    try {
      chrome.storage.sync.get(keys, result => {
        if (chrome.runtime.lastError || !result || typeof result !== 'object') {
          resolve(null);
          return;
        }
        resolve(result);
      });
    } catch (error) {
      resolve(null);
    }
  });
}

function storageSet(settings) {
  return new Promise(resolve => {
    try {
      chrome.storage.sync.set(settings, () => resolve(!chrome.runtime.lastError));
    } catch (error) {
      resolve(false);
    }
  });
}

async function loadSettings() {
  const storedSettings = (await storageGet(['settingsVersion', 'displaySpeeds', 'customSpeeds', 'hideSettings', 'defaultSpeed', 'shortcutSettings', 'languageOverride'])) || {};
  const settings = migrateSettings(storedSettings);
  if (settings !== storedSettings) await storageSet({ displaySpeeds: settings.displaySpeeds, settingsVersion: SETTINGS_VERSION });
  return settings;
}

function render(settings) {
  settings = settings && typeof settings === 'object' && !Array.isArray(settings) ? settings : {};
  const legacyCustom = settings.customSpeeds === undefined ? [] : normalizePopupSpeeds(settings.customSpeeds, []);
  const legacy = [...DEFAULT_SPEEDS, ...legacyCustom];
  const displaySpeeds = settings.displaySpeeds === undefined ? legacy : normalizePopupSpeeds(settings.displaySpeeds);
  const defaultSpeed = formatSpeed(settings.defaultSpeed);
  document.getElementById('displaySpeeds').value = displaySpeeds.map(speed => speed.value).join(', ');
  shortcuts = normalizePopupShortcuts(settings.shortcutSettings);
  document.getElementById('defaultSpeed').value = defaultSpeed && Number(defaultSpeed) >= MIN_SPEED && Number(defaultSpeed) <= MAX_SPEED ? defaultSpeed : DEFAULT_SPEED;
  refreshShortcutLabels();
}

function parseDisplaySpeeds() {
  const values = document.getElementById('displaySpeeds').value.split(/[，,\s]+/).filter(Boolean).map(formatSpeed);
  const unique = [];
  for (const value of values) {
    if (!value || Number(value) < MIN_SPEED || Number(value) > MAX_SPEED || unique.some(item => speedKey(item) === speedKey(value))) continue;
    unique.push(value);
  }
  return unique;
}
function captureShortcut(id, name) {
  document.getElementById(id).addEventListener('keydown', async event => {
    event.preventDefault();
    shortcuts[name] = event.code;
    event.currentTarget.value = labelFor(event.code);
    await save();
  });
}
async function save() {
  const values = parseDisplaySpeeds();
  const defaultSpeed = formatSpeed(document.getElementById('defaultSpeed').value);
  if (!values.length || !defaultSpeed || Number(defaultSpeed) < MIN_SPEED || Number(defaultSpeed) > MAX_SPEED) return false;
  const displaySpeeds = values.map(value => ({ value, label: `${value}x`, visible: true }));
  return storageSet({ settingsVersion: SETTINGS_VERSION, displaySpeeds, defaultSpeed, shortcutSettings: shortcuts, customSpeeds: [], hideSettings: {} });
}

let saveTimer;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 300);
}

document.addEventListener('DOMContentLoaded', async () => {
  const settings = await loadSettings();
  applyLanguage(settings.languageOverride || browserLanguage());
  render(settings);
  ['shortcutUp', 'shortcutDown', 'shortcutDefault'].forEach((id, index) => captureShortcut(id, ['up', 'down', 'default'][index]));
  document.getElementById('languageToggle').addEventListener('click', async () => {
    applyLanguage(currentLanguage === 'zh' ? 'en' : 'zh');
    refreshShortcutLabels();
    await storageSet({ languageOverride: currentLanguage });
  });
  document.getElementById('displaySpeeds').addEventListener('input', scheduleSave);
  document.getElementById('defaultSpeed').addEventListener('input', scheduleSave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });
  window.addEventListener('blur', save);
  window.addEventListener('pagehide', save);
});
