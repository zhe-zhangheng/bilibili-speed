(function() {
  'use strict';

  const {
    minSpeed: MIN_SPEED,
    maxSpeed: MAX_SPEED,
    defaultSpeed: DEFAULT_SPEED,
    speeds: DEFAULT_SPEEDS,
    bilibiliSpeeds: DEFAULT_BILIBILI_SPEEDS,
    shortcuts: DEFAULT_SHORTCUTS,
    migrateSettings
  } = globalThis.BILIBILI_SPEED_DEFAULTS;
  const { isSupportedVideoUrl } = globalThis.BILIBILI_SPEED_URLS;
  const ACTIVE_SPEED_KEY = 'bilibili-speed:activeSpeed';
  const MENU_SELECTOR = 'ul.bpx-player-ctrl-playbackrate-menu';
  const CONTROL_SELECTOR = '[class*="bpx-player-ctrl-playbackrate"]';
  const RESULT_SELECTOR = '.bpx-player-ctrl-playbackrate-result';
  const MENU_BOUND_ATTR = 'data-bilibili-speed-delegated';
  const WHEEL_BOUND_ATTR = 'data-bilibili-speed-wheel-bound';
  const DEBOUNCE_DELAY = 120;

  let cachedSpeeds = null;
  let cachedHideSettings = null;
  let cachedDefaultSpeed = null;
  let cachedShortcuts = { ...DEFAULT_SHORTCUTS };
  let cachedDisplaySpeeds = null;
  let hasAppliedInitialDefault = false;
  let isResetToOriginal = false;
  let observer = null;
  let updateTimer = null;
  let speedToast = null;
  let speedToastTimer = null;
  let lastUrl = window.location.href;
  let originalPushState = null;
  let originalReplaceState = null;
  const boundVideos = new WeakSet();

  function normalizeSpeed(value) {
    const speed = Number(value);
    if (!Number.isFinite(speed) || speed <= 0 || speed < MIN_SPEED || speed > MAX_SPEED) {
      return null;
    }
    return speed % 1 === 0 ? speed.toFixed(1) : String(speed);
  }

  function normalizeSpeedSetting(speed) {
    if (!speed || typeof speed !== 'object' || Array.isArray(speed)) {
      return null;
    }
    const value = normalizeSpeed(speed.value);
    if (!value || typeof speed.label !== 'string' && speed.label !== undefined) {
      return null;
    }
    return { value, label: speed.label || `${value}x`, visible: speed.visible !== false };
  }

  function normalizeSpeedSettings(value, fallback = DEFAULT_SPEEDS) {
    if (!Array.isArray(value)) {
      return fallback;
    }
    const normalized = value.map(normalizeSpeedSetting).filter(Boolean);
    return normalized.length ? normalized : fallback;
  }

  function normalizeHideSettings(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  }

  function normalizeShortcuts(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? { ...cachedShortcuts, ...value } : { ...cachedShortcuts };
  }

  function normalizeSpeedKey(value) {
    const speed = Number.parseFloat(value);
    return Number.isFinite(speed) ? speed.toFixed(2) : null;
  }

  function isDefaultBilibiliSpeed(value) {
    const key = normalizeSpeedKey(value);
    return Boolean(key && DEFAULT_BILIBILI_SPEEDS.some(speed => normalizeSpeedKey(speed) === key));
  }

  function getStoredActiveSpeed() {
    try {
      return normalizeSpeed(window.sessionStorage.getItem(ACTIVE_SPEED_KEY));
    } catch (error) {
      console.error('Bilibili Speed Controller: Could not read session speed', error);
      return null;
    }
  }

  function setStoredActiveSpeed(speed) {
    const normalized = normalizeSpeed(speed);
    if (!normalized) {
      return;
    }
    try {
      window.sessionStorage.setItem(ACTIVE_SPEED_KEY, normalized);
    } catch (error) {
      console.error('Bilibili Speed Controller: Could not save session speed', error);
    }
  }

  function getVideo() {
    return document.querySelector('video');
  }

  function getMenu() {
    return document.querySelector(MENU_SELECTOR);
  }

  function getResultElement() {
    return document.querySelector(RESULT_SELECTOR);
  }

  function showSpeedToast(speed) {
    const normalized = normalizeSpeed(speed);
    if (!normalized) return;

    if (!speedToast) {
      speedToast = document.createElement('div');
      speedToast.setAttribute('role', 'status');
      speedToast.setAttribute('aria-live', 'polite');
      Object.assign(speedToast.style, {
        position: 'fixed',
        top: '0',
        left: '0',
        zIndex: '2147483647',
        padding: '10px 16px',
        borderRadius: '8px',
        background: 'rgba(0, 0, 0, 0.72)',
        color: '#fff',
        font: '600 18px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        letterSpacing: '0',
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.18)',
        pointerEvents: 'none',
        opacity: '0',
        transform: 'translateY(-4px)',
        transition: 'opacity 150ms ease, transform 150ms ease'
      });
    }

    const toastHost = document.fullscreenElement || document.documentElement;
    if (speedToast.parentElement !== toastHost) toastHost.appendChild(speedToast);

    const video = getVideo();
    const videoRect = video ? video.getBoundingClientRect() : null;
    const top = videoRect ? videoRect.top + 24 : 24;
    const left = videoRect ? videoRect.left + 24 : 24;
    speedToast.style.top = `${Math.max(0, top)}px`;
    speedToast.style.left = `${Math.max(0, left)}px`;
    speedToast.textContent = `${normalized}x`;
    speedToast.style.opacity = '1';
    speedToast.style.transform = 'translateY(0)';
    clearTimeout(speedToastTimer);
    speedToastTimer = setTimeout(() => {
      if (!speedToast) return;
      speedToast.style.opacity = '0';
      speedToast.style.transform = 'translateY(-4px)';
    }, 900);
  }

  function readSpeedFromResultText() {
    const resultElement = getResultElement();
    if (!resultElement) {
      return null;
    }
    const match = resultElement.textContent.trim().match(/([\d.]+)x?/i);
    return match && match[1] ? normalizeSpeed(match[1]) : null;
  }

  function getActiveSpeed() {
    const video = getVideo();
    if (video && Number.isFinite(video.playbackRate) && video.playbackRate > 0) {
      return normalizeSpeed(video.playbackRate);
    }
    return readSpeedFromResultText() || getStoredActiveSpeed() || DEFAULT_SPEED;
  }

  function getCustomSpeeds() {
    return new Promise((resolve) => {
      if (isResetToOriginal) {
        cachedSpeeds = [];
        cachedHideSettings = {};
        resolve({ speeds: [], hideSettings: {} });
        return;
      }

      try {
        if (typeof chrome !== 'undefined' && chrome.storage) {
          chrome.storage.sync.get(['settingsVersion', 'customSpeeds', 'hideSettings', 'defaultSpeed', 'shortcutSettings', 'displaySpeeds'], (storedSettings) => {
            try {
              if (chrome.runtime.lastError || !storedSettings || typeof storedSettings !== 'object') {
                cachedDisplaySpeeds = null;
                cachedSpeeds = DEFAULT_SPEEDS;
                cachedHideSettings = {};
                cachedDefaultSpeed = DEFAULT_SPEED;
                resolve({ speeds: cachedSpeeds, hideSettings: cachedHideSettings, defaultSpeed: cachedDefaultSpeed });
                return;
              }
              const result = migrateSettings(storedSettings);
              if (result !== storedSettings) chrome.storage.sync.set({ displaySpeeds: result.displaySpeeds, settingsVersion: result.settingsVersion });
              const hasDisplaySpeeds = Object.prototype.hasOwnProperty.call(result, 'displaySpeeds');
              const normalizedDisplaySpeeds = normalizeSpeedSettings(result.displaySpeeds);
              cachedDisplaySpeeds = hasDisplaySpeeds ? normalizedDisplaySpeeds : null;
              cachedSpeeds = hasDisplaySpeeds ? normalizedDisplaySpeeds : normalizeSpeedSettings(result.customSpeeds);
              cachedHideSettings = hasDisplaySpeeds
                ? Object.fromEntries(normalizedDisplaySpeeds.map(speed => [normalizeSpeedKey(speed.value), speed.visible === false]))
                : normalizeHideSettings(result.hideSettings);
              cachedDefaultSpeed = normalizeSpeed(result.defaultSpeed) || DEFAULT_SPEED;
              cachedShortcuts = normalizeShortcuts(result.shortcutSettings);
              resolve({ speeds: cachedSpeeds, hideSettings: cachedHideSettings, defaultSpeed: cachedDefaultSpeed });
            } catch (error) {
              console.error('Bilibili Speed Controller: Could not parse storage, using defaults', error);
              cachedDisplaySpeeds = null;
              cachedSpeeds = DEFAULT_SPEEDS;
              cachedHideSettings = {};
              cachedDefaultSpeed = DEFAULT_SPEED;
              resolve({ speeds: cachedSpeeds, hideSettings: cachedHideSettings, defaultSpeed: cachedDefaultSpeed });
            }
          });
        } else {
          cachedSpeeds = DEFAULT_SPEEDS;
          cachedHideSettings = {};
          cachedDefaultSpeed = DEFAULT_SPEED;
          resolve({ speeds: DEFAULT_SPEEDS, hideSettings: {}, defaultSpeed: cachedDefaultSpeed });
        }
      } catch (error) {
        console.error('Bilibili Speed Controller: Could not access storage, using defaults', error);
        cachedDisplaySpeeds = null;
        cachedSpeeds = DEFAULT_SPEEDS;
        cachedHideSettings = {};
        cachedDefaultSpeed = DEFAULT_SPEED;
        resolve({ speeds: DEFAULT_SPEEDS, hideSettings: {}, defaultSpeed: cachedDefaultSpeed });
      }
    });
  }

  function insertSpeedInOrder(menuUl, newElement, newValue) {
    const allItems = menuUl.querySelectorAll('li[data-value]');
    const newValueFloat = Number.parseFloat(newValue);

    for (const item of allItems) {
      const itemValue = Number.parseFloat(item.getAttribute('data-value'));
      if (newValueFloat > itemValue) {
        menuUl.insertBefore(newElement, item);
        return;
      }
    }

    menuUl.appendChild(newElement);
  }

  function resetToOriginalSpeeds(menuUl) {
    const allSpeedItems = menuUl.querySelectorAll('li[data-value]');
    allSpeedItems.forEach(item => {
      if (!isDefaultBilibiliSpeed(item.getAttribute('data-value'))) {
        item.remove();
        return;
      }
      item.style.display = '';
      item.classList.remove('bilibili-speed-custom');
    });
  }

  function syncCustomSpeedItems(menuUl, customSpeeds) {
    const currentSpeedValues = new Set(customSpeeds.map(speed => normalizeSpeedKey(speed.value)));

    menuUl.querySelectorAll('li[data-value].bilibili-speed-custom').forEach(item => {
      const itemValue = normalizeSpeedKey(item.getAttribute('data-value'));
      if (!currentSpeedValues.has(itemValue)) {
        item.remove();
      }
    });

    for (const speed of customSpeeds) {
      const speedKey = normalizeSpeedKey(speed.value);
      const matchingItems = Array.from(menuUl.querySelectorAll('li[data-value]')).filter(item => {
        return normalizeSpeedKey(item.getAttribute('data-value')) === speedKey;
      });
      const isBilibiliSpeed = isDefaultBilibiliSpeed(speed.value);
      if (!isBilibiliSpeed) {
        matchingItems.filter(item => !item.classList.contains('bilibili-speed-custom')).forEach(item => item.remove());
      }
      const exists = isBilibiliSpeed
        ? matchingItems.length > 0
        : matchingItems.some(item => item.classList.contains('bilibili-speed-custom'));

      if (!exists) {
        const li = document.createElement('li');
        li.className = 'bpx-player-ctrl-playbackrate-menu-item bilibili-speed-custom';
        li.setAttribute('data-value', speed.value);
        li.textContent = speed.label;
        insertSpeedInOrder(menuUl, li, speed.value);
      }
    }
  }

  function updateMenuActiveState(menuUl, speed) {
    const activeKey = normalizeSpeedKey(speed);
    menuUl.querySelectorAll('li[data-value]').forEach(item => {
      const itemKey = normalizeSpeedKey(item.getAttribute('data-value'));
      item.classList.toggle('bpx-state-active', Boolean(activeKey && itemKey === activeKey));
    });
  }

  function updateResultText(speed) {
    const normalized = normalizeSpeed(speed);
    const resultElement = getResultElement();
    if (resultElement && normalized) {
      resultElement.textContent = `${normalized}x`;
    }
  }

  function applyHideSettings(menuUl, hideSettings) {
    const configuredKeys = cachedDisplaySpeeds ? new Set(cachedDisplaySpeeds.map(speed => normalizeSpeedKey(speed.value))) : null;
    menuUl.querySelectorAll('li[data-value]').forEach(item => {
      const speedKey = normalizeSpeedKey(item.getAttribute('data-value'));
      if (!speedKey) return;
      const removed = configuredKeys && !configuredKeys.has(speedKey);
      item.style.display = removed || hideSettings[speedKey] ? 'none' : 'list-item';
    });
  }

  function applySpeed(speed, options = {}) {
    const normalized = normalizeSpeed(speed);
    if (!normalized) {
      return;
    }

    const video = getVideo();
    if (video) {
      video.playbackRate = Number.parseFloat(normalized);
    }

    if (options.persist !== false) {
      setStoredActiveSpeed(normalized);
    }

    const menuUl = getMenu();
    if (menuUl) {
      updateMenuActiveState(menuUl, normalized);
      if (cachedHideSettings) {
        applyHideSettings(menuUl, cachedHideSettings);
      }
    }

    updateResultText(normalized);
  }

  function restoreStoredSpeed() {
    const storedSpeed = getStoredActiveSpeed() || cachedDefaultSpeed;
    if (storedSpeed) {
      applySpeed(storedSpeed, { persist: !getStoredActiveSpeed() });
    }
  }

  function bindVideoLifecycle(video) {
    if (!video || boundVideos.has(video)) {
      return;
    }

    boundVideos.add(video);

    const restore = () => {
      restoreStoredSpeed();
      scheduleUpdate();
    };

    video.addEventListener('loadedmetadata', restore);
    video.addEventListener('canplay', restore);
    video.addEventListener('play', restore);
  }

  function getSelectableSpeeds(menuUl = getMenu()) {
    if (cachedDisplaySpeeds) {
      return cachedDisplaySpeeds.filter(speed => speed.visible !== false).map(speed => normalizeSpeed(speed.value)).filter(Boolean).sort((a, b) => Number.parseFloat(a) - Number.parseFloat(b));
    }
    return menuUl ? Array.from(menuUl.querySelectorAll('li[data-value]')).filter(item => item.style.display !== 'none').map(item => normalizeSpeed(item.getAttribute('data-value'))).filter(Boolean).sort((a, b) => Number.parseFloat(a) - Number.parseFloat(b)) : [];
  }

  function shiftSpeed(direction) {
    const speeds = getSelectableSpeeds();
    if (speeds.length < 2) return null;
    const current = Number.parseFloat(getActiveSpeed());
    let index;
    if (direction > 0) {
      index = speeds.findIndex(speed => Number.parseFloat(speed) > current);
      if (index < 0) index = speeds.length - 1;
    } else {
      index = speeds.findIndex(speed => Number.parseFloat(speed) >= current) - 1;
      if (index < 0) index = 0;
    }
    applySpeed(speeds[index]);
    return speeds[index];
  }

  function bindWheelControl() {
    const control = getResultElement();
    if (!control || control.hasAttribute(WHEEL_BOUND_ATTR)) return;
    control.setAttribute(WHEEL_BOUND_ATTR, 'true');
    control.addEventListener('wheel', (event) => {
      event.preventDefault();
      event.stopPropagation();
      shiftSpeed(event.deltaY < 0 ? 1 : -1);
    }, { passive: false });
  }

  function bindMenuDelegation(menuUl) {
    if (menuUl.hasAttribute(MENU_BOUND_ATTR)) {
      return;
    }

    menuUl.setAttribute(MENU_BOUND_ATTR, 'true');
    menuUl.addEventListener('click', (event) => {
      if (!(event.target instanceof Element)) {
        return;
      }

      const item = event.target.closest('.bpx-player-ctrl-playbackrate-menu-item[data-value]');
      if (!item || !menuUl.contains(item)) {
        return;
      }

      const selectedSpeed = item.getAttribute('data-value');
      setStoredActiveSpeed(selectedSpeed);
      setTimeout(() => applySpeed(selectedSpeed), 0);
    }, true);
  }

  async function updatePlaybackMenu() {
    if (!isSupportedVideoUrl(window.location.href)) {
      return;
    }

    const sessionSpeed = getStoredActiveSpeed();
    const sessionSpeedConfigured = !cachedDisplaySpeeds || cachedDisplaySpeeds.some(speed => normalizeSpeedKey(speed.value) === normalizeSpeedKey(sessionSpeed));
    const usableSessionSpeed = sessionSpeedConfigured ? sessionSpeed : null;
    if (usableSessionSpeed) {
      applySpeed(usableSessionSpeed);
    }

    bindVideoLifecycle(getVideo());

    const menuUl = getMenu();
    if (!menuUl) {
      return;
    }

    const { speeds: customSpeeds, hideSettings } =
      (cachedSpeeds && cachedHideSettings !== null)
        ? { speeds: cachedSpeeds, hideSettings: cachedHideSettings }
        : await getCustomSpeeds();

    if (isResetToOriginal) {
      resetToOriginalSpeeds(menuUl);
    } else {
      syncCustomSpeedItems(menuUl, customSpeeds);
    }

    bindMenuDelegation(menuUl);

    const activeSpeed = !hasAppliedInitialDefault || !sessionSpeedConfigured ? (cachedDefaultSpeed || DEFAULT_SPEED) : (usableSessionSpeed || getActiveSpeed());
    applySpeed(activeSpeed);
    hasAppliedInitialDefault = true;
    applyHideSettings(menuUl, hideSettings);
    updateMenuActiveState(menuUl, activeSpeed);
    bindWheelControl();
  }

  function scheduleUpdate(delay = DEBOUNCE_DELAY) {
    if (updateTimer) {
      clearTimeout(updateTimer);
    }
    updateTimer = setTimeout(() => {
      updateTimer = null;
      updatePlaybackMenu();
    }, delay);
  }

  function handleRouteChange() {
    if (lastUrl === window.location.href) {
      return;
    }
    lastUrl = window.location.href;
    scheduleUpdate(250);
  }

  function installRouteListeners() {
    if (originalPushState || originalReplaceState) {
      return;
    }

    originalPushState = history.pushState;
    originalReplaceState = history.replaceState;

    history.pushState = function() {
      const result = originalPushState.apply(this, arguments);
      handleRouteChange();
      return result;
    };

    history.replaceState = function() {
      const result = originalReplaceState.apply(this, arguments);
      handleRouteChange();
      return result;
    };

    window.addEventListener('popstate', handleRouteChange);
  }

  function initObserver() {
    if (observer) {
      observer.disconnect();
    }

    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type !== 'childList' || mutation.addedNodes.length === 0) {
          continue;
        }

        for (const node of mutation.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) {
            continue;
          }

          if (
            node.matches && (
              node.matches('video') ||
              node.matches(CONTROL_SELECTOR) ||
              node.matches(MENU_SELECTOR) ||
              node.matches(`${MENU_SELECTOR} > li`)
            )
          ) {
            scheduleUpdate();
            return;
          }

          if (
            node.querySelector && (
              node.querySelector('video') ||
              node.querySelector(CONTROL_SELECTOR) ||
              node.querySelector(MENU_SELECTOR) ||
              node.closest(MENU_SELECTOR)
            )
          ) {
            scheduleUpdate();
            return;
          }
        }
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  }

  function handleSpeedUpdates(data) {
    if (data.speeds) {
      cachedSpeeds = data.speeds;
    }
    if (data.hideSettings) {
      cachedHideSettings = data.hideSettings;
    }

    if (data.action === 'resetToOriginal') {
      isResetToOriginal = true;
      cachedSpeeds = [];
      cachedHideSettings = {};
      scheduleUpdate(0);
      return;
    }

    if (data.action === 'speedsUpdated') {
      isResetToOriginal = false;
      scheduleUpdate(10);
      return;
    }

    if (data.action === 'hideSettingsChanged') {
      const menuUl = getMenu();
      if (menuUl && data.hideSettings) {
        applyHideSettings(menuUl, data.hideSettings);
      }
    }
  }

  function handleStorageChanges(changes, namespace) {
    if (namespace !== 'sync' || (!changes.customSpeeds && !changes.hideSettings && !changes.defaultSpeed && !changes.displaySpeeds && !changes.shortcutSettings)) {
      return;
    }

    if (changes.customSpeeds) {
      cachedSpeeds = normalizeSpeedSettings(changes.customSpeeds.newValue);
      isResetToOriginal = Array.isArray(changes.customSpeeds.newValue) && changes.customSpeeds.newValue.length === 0;
    }
    if (changes.hideSettings) {
      cachedHideSettings = normalizeHideSettings(changes.hideSettings.newValue);
    }
    if (changes.displaySpeeds) {
      cachedDisplaySpeeds = Array.isArray(changes.displaySpeeds.newValue) ? normalizeSpeedSettings(changes.displaySpeeds.newValue) : null;
      cachedSpeeds = cachedDisplaySpeeds || DEFAULT_SPEEDS;
      cachedHideSettings = cachedDisplaySpeeds ? Object.fromEntries(cachedDisplaySpeeds.map(speed => [normalizeSpeedKey(speed.value), speed.visible === false])) : {};
      isResetToOriginal = false;
    }
    if (changes.defaultSpeed) {
      cachedDefaultSpeed = normalizeSpeed(changes.defaultSpeed.newValue) || DEFAULT_SPEED;
      applySpeed(cachedDefaultSpeed);
    }
    if (changes.shortcutSettings) {
      cachedShortcuts = normalizeShortcuts(changes.shortcutSettings.newValue);
    }

    scheduleUpdate();
  }

  function handleRuntimeMessage(request, sender, sendResponse) {
    if (request.action === 'speedsUpdated' || request.action === 'hideSettingsChanged' || request.action === 'resetToOriginal') {
      handleSpeedUpdates(request);
      sendResponse({ status: 'ok' });
      return true;
    }

    if (request.action === 'getActiveSpeed') {
      sendResponse({ activeSpeed: getActiveSpeed() });
      return true;
    }

    sendResponse({ status: 'ignored' });
    return true;
  }

  function handleShortcut(event) {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target.isContentEditable) return;
    let speed = null;
    if (event.code === cachedShortcuts.up) speed = shiftSpeed(1);
    else if (event.code === cachedShortcuts.down) speed = shiftSpeed(-1);
    else if (event.code === cachedShortcuts.default && cachedDefaultSpeed) {
      applySpeed(cachedDefaultSpeed);
      speed = cachedDefaultSpeed;
    } else return;
    if (speed) showSpeedToast(speed);
    event.preventDefault();
    event.stopPropagation();
  }

  function installRuntimeListeners() {
    window.addEventListener('keydown', handleShortcut, true);
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener(handleRuntimeMessage);
    }

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener(handleStorageChanges);
    }
  }

  function removeRuntimeListeners() {
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      try {
        chrome.runtime.onMessage.removeListener(handleRuntimeMessage);
      } catch (error) {
        console.error('Bilibili Speed Controller: Could not remove message listener', error);
      }
    }

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      try {
        chrome.storage.onChanged.removeListener(handleStorageChanges);
      } catch (error) {
        console.error('Bilibili Speed Controller: Could not remove storage listener', error);
      }
    }
  }

  function cleanup() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (updateTimer) {
      clearTimeout(updateTimer);
      updateTimer = null;
    }
    if (speedToastTimer) {
      clearTimeout(speedToastTimer);
      speedToastTimer = null;
    }
    if (speedToast) {
      speedToast.remove();
      speedToast = null;
    }
    window.removeEventListener('popstate', handleRouteChange);
    window.removeEventListener('keydown', handleShortcut, true);
    if (originalPushState) {
      history.pushState = originalPushState;
      originalPushState = null;
    }
    if (originalReplaceState) {
      history.replaceState = originalReplaceState;
      originalReplaceState = null;
    }
    removeRuntimeListeners();
  }

  function init() {
    installRouteListeners();
    installRuntimeListeners();
    initObserver();
    scheduleUpdate(0);
    window.addEventListener('beforeunload', cleanup, { once: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
