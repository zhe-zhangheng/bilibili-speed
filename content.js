(function() {
  'use strict';

  const DEFAULT_SPEEDS = [
    { value: "4.0", label: "4.0x" },
    { value: "3.75", label: "3.75x" },
    { value: "3.5", label: "3.5x" },
    { value: "3.25", label: "3.25x" },
    { value: "3.0", label: "3.0x" },
    { value: "2.5", label: "2.5x" }
  ];

  const DEFAULT_BILIBILI_SPEEDS = ["0.5", "0.75", "1.0", "1.25", "1.5", "2.0"];
  const ACTIVE_SPEED_KEY = 'bilibili-speed:activeSpeed';
  const MENU_SELECTOR = 'ul.bpx-player-ctrl-playbackrate-menu';
  const CONTROL_SELECTOR = '[class*="bpx-player-ctrl-playbackrate"]';
  const RESULT_SELECTOR = '.bpx-player-ctrl-playbackrate-result';
  const MENU_BOUND_ATTR = 'data-bilibili-speed-delegated';
  const DEBOUNCE_DELAY = 120;

  let cachedSpeeds = null;
  let cachedHideSettings = null;
  let isResetToOriginal = false;
  let observer = null;
  let updateTimer = null;
  let lastUrl = window.location.href;
  let originalPushState = null;
  let originalReplaceState = null;
  const boundVideos = new WeakSet();

  function normalizeSpeed(value) {
    const speed = Number.parseFloat(value);
    if (!Number.isFinite(speed)) {
      return null;
    }
    return speed % 1 === 0 ? speed.toFixed(1) : String(speed);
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
    const playbackRateControl = document.querySelector(CONTROL_SELECTOR);
    return playbackRateControl ? playbackRateControl.querySelector(MENU_SELECTOR) : null;
  }

  function getResultElement() {
    const playbackRateControl = document.querySelector(CONTROL_SELECTOR);
    return playbackRateControl ? playbackRateControl.querySelector(RESULT_SELECTOR) : null;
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
    return readSpeedFromResultText() || getStoredActiveSpeed() || '1.0';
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
          chrome.storage.sync.get(['customSpeeds', 'hideSettings'], (result) => {
            cachedSpeeds = result.customSpeeds || DEFAULT_SPEEDS;
            cachedHideSettings = result.hideSettings || {};
            resolve({ speeds: cachedSpeeds, hideSettings: cachedHideSettings });
          });
        } else {
          cachedSpeeds = DEFAULT_SPEEDS;
          cachedHideSettings = {};
          resolve({ speeds: DEFAULT_SPEEDS, hideSettings: {} });
        }
      } catch (error) {
        console.error('Bilibili Speed Controller: Could not access storage, using defaults', error);
        cachedSpeeds = DEFAULT_SPEEDS;
        cachedHideSettings = {};
        resolve({ speeds: DEFAULT_SPEEDS, hideSettings: {} });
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
      const exists = Array.from(menuUl.querySelectorAll('li[data-value]')).some(item => {
        return normalizeSpeedKey(item.getAttribute('data-value')) === speedKey;
      });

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
    const activeKey = normalizeSpeedKey(getActiveSpeed());
    menuUl.querySelectorAll('li[data-value]').forEach(item => {
      const speedKey = normalizeSpeedKey(item.getAttribute('data-value'));
      if (!speedKey || speedKey === '1.00' || speedKey === activeKey) {
        item.style.display = '';
        return;
      }
      item.style.display = hideSettings[speedKey] ? 'none' : '';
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
    const storedSpeed = getStoredActiveSpeed();
    if (storedSpeed) {
      applySpeed(storedSpeed, { persist: false });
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
    if (!window.location.href.includes('bilibili.com/video')) {
      return;
    }

    const sessionSpeed = getStoredActiveSpeed();
    if (sessionSpeed) {
      applySpeed(sessionSpeed);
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

    const activeSpeed = sessionSpeed || getActiveSpeed();
    applySpeed(activeSpeed, { persist: Boolean(sessionSpeed) });
    applyHideSettings(menuUl, hideSettings);
    updateMenuActiveState(menuUl, activeSpeed);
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
              node.matches(MENU_SELECTOR)
            )
          ) {
            scheduleUpdate();
            return;
          }

          if (
            node.querySelector && (
              node.querySelector('video') ||
              node.querySelector(CONTROL_SELECTOR) ||
              node.querySelector(MENU_SELECTOR)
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
    if (namespace !== 'sync' || (!changes.customSpeeds && !changes.hideSettings)) {
      return;
    }

    if (changes.customSpeeds) {
      cachedSpeeds = changes.customSpeeds.newValue || DEFAULT_SPEEDS;
      isResetToOriginal = Array.isArray(changes.customSpeeds.newValue) && changes.customSpeeds.newValue.length === 0;
    }
    if (changes.hideSettings) {
      cachedHideSettings = changes.hideSettings.newValue || {};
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

  function installRuntimeListeners() {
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
    window.removeEventListener('popstate', handleRouteChange);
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
