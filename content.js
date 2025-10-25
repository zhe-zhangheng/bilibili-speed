(function() {
  'use strict';

  // Default custom speeds (in case storage is not available)
  const DEFAULT_SPEEDS = [
    { value: "4.0", label: "4.0x" },
    { value: "3.75", label: "3.75x" },
    { value: "3.5", label: "3.5x" },
    { value: "3.25", label: "3.25x" },
    { value: "3.0", label: "3.0x" },
    { value: "2.5", label: "2.5x" }
  ];

  // Default speeds that can be hidden
  const DEFAULT_BILIBILI_SPEEDS = ["0.5", "0.75", "1.0", "1.25", "1.5", "2.0"];

  // Cache for custom speeds
  let cachedSpeeds = null;
  let cachedHideSettings = null; // Store individual hide settings for each speed
  let cachedActiveSpeed = null; // Store the currently active speed
  let observer = null;
  let isProcessing = false;
  let processingTimeout = null;
  let isResetToOriginal = false; // Flag to indicate if we're in "reset to original" mode
  let defaultSpeedElements = {}; // Store references to default speed elements for hide/show functionality

  // Function to get custom speeds and hide settings from storage
  function getCustomSpeeds() {
    return new Promise((resolve) => {
      try {
        if (chrome && chrome.storage) {
          chrome.storage.sync.get(['customSpeeds', 'hideSettings'], (result) => {
            // Check if we're in "reset to original" mode
            if (isResetToOriginal) {
              // In reset to original mode, we don't want any custom speeds
              cachedSpeeds = [];
              cachedHideSettings = {};
              resolve({ speeds: [], hideSettings: {} });
            } else {
              // Normal mode - use stored speeds or defaults
              cachedSpeeds = result.customSpeeds || DEFAULT_SPEEDS;
              cachedHideSettings = result.hideSettings || {};
              resolve({ speeds: cachedSpeeds, hideSettings: cachedHideSettings });
            }
          });
        } else {
          if (isResetToOriginal) {
            cachedSpeeds = [];
            cachedHideSettings = {};
            resolve({ speeds: [], hideSettings: {} });
          } else {
            cachedSpeeds = DEFAULT_SPEEDS;
            cachedHideSettings = {};
            resolve({ speeds: DEFAULT_SPEEDS, hideSettings: {} });
          }
        }
      } catch (error) {
        console.error('Bilibili Speed Controller: Could not access storage, using defaults', error);
        if (isResetToOriginal) {
          cachedSpeeds = [];
          cachedHideSettings = {};
          resolve({ speeds: [], hideSettings: {} });
        } else {
          cachedSpeeds = DEFAULT_SPEEDS;
          cachedHideSettings = {};
          resolve({ speeds: DEFAULT_SPEEDS, hideSettings: {} });
        }
      }
    });
  }

  // Function to add default custom speeds for "reset to custom" mode
  function addDefaultCustomSpeeds(menuUl) {
    // Add each default custom speed to the menu
    for (const speed of DEFAULT_SPEEDS) {
      // Check if the speed option already exists to avoid duplicates
      if (!menuUl.querySelector(`li[data-value="${speed.value}"]`)) {
        const li = document.createElement('li');
        li.className = 'bpx-player-ctrl-playbackrate-menu-item bilibili-speed-custom'; // Add custom class
        li.setAttribute('data-value', speed.value);
        li.textContent = speed.label;
        // Insert in the correct position to maintain descending order
        insertSpeedInOrder(menuUl, li, speed.value);
      }
    }
  }

  // Function to reset to original speeds - completely remove all custom speeds
  function resetToOriginalSpeeds(menuUl) {
    // Clear the default speed elements cache
    defaultSpeedElements = {};
    // Remove all custom speed items completely
    const allSpeedItems = menuUl.querySelectorAll('li[data-value]');
    allSpeedItems.forEach(item => {
      const speedValue = item.getAttribute('data-value');
      const normalizedValue = parseFloat(speedValue).toFixed(2);
      // For reset to original, we want to show only default Bilibili speeds
      // Check if this is a default Bilibili speed
      // Convert to a consistent format for comparison
      const numericValue = parseFloat(normalizedValue);
      const isDefaultSpeed = DEFAULT_BILIBILI_SPEEDS.some(speed => 
        parseFloat(speed) === numericValue
      );
      if (!isDefaultSpeed) {
        // Remove non-default speeds completely
        item.remove();
      } else {
        // For default speeds, ensure they are visible and don't have custom classes
        item.style.display = '';
        if (item.classList.contains('bilibili-speed-custom')) {
          item.classList.remove('bilibili-speed-custom');
        }
        // Store reference to default speed elements for hide/show functionality
        defaultSpeedElements[normalizedValue] = item;
      }
    });
    // Reattach event listeners to remaining items
    attachEventListeners(menuUl);
  }

  // Function to get the currently active speed from the player
  function getActiveSpeed() {
    try {
      // Find the playback rate control element
      const playbackRateControl = document.querySelector('[class*="bpx-player-ctrl-playbackrate"]');
      if (!playbackRateControl) {
        return null;
      }
      // Find the result display element that shows the current speed
      const resultElement = playbackRateControl.querySelector('.bpx-player-ctrl-playbackrate-result');
      if (!resultElement) {
        return null;
      }
      // Get the text content and extract the speed value
      const text = resultElement.textContent.trim();
      if (text === '倍速' || text === 'Speed') {
        // If it just says "倍速" or "Speed", the active speed is 1.0x
        return '1.0';
      }
      // Extract the numeric value from the text (e.g., "1.5x" -> "1.5")
      const match = text.match(/([\d.]+)x?/i);
      if (match && match[1]) {
        return match[1];
      }
      return null;
    } catch (error) {
      console.error('Bilibili Speed Controller: Could not determine active speed', error);
      return null;
    }
  }

  // Function to add custom playback speeds
  async function addCustomPlaybackSpeeds() {
    // Clear any pending processing
    if (processingTimeout) {
      clearTimeout(processingTimeout);
      processingTimeout = null;
    }
    // Prevent multiple simultaneous executions
    if (isProcessing) {
      // Schedule a retry after a short delay
      processingTimeout = setTimeout(addCustomPlaybackSpeeds, 100);
      return;
    }
    isProcessing = true;
    try {
      // Check if we're on a Bilibili video page
      if (!window.location.href.includes('bilibili.com/video')) {
        isProcessing = false;
        return;
      }
      // Find the playback rate control element
      const playbackRateControl = document.querySelector('[class*="bpx-player-ctrl-playbackrate"]');
      if (!playbackRateControl) {
        isProcessing = false;
        return;
      }
      // Find the menu UL element
      const menuUl = playbackRateControl.querySelector('ul.bpx-player-ctrl-playbackrate-menu');
      if (!menuUl) {
        isProcessing = false;
        return;
      }
      // Get the currently active speed
      cachedActiveSpeed = getActiveSpeed();
      // Get custom speeds and hide settings from storage or cache
      const { speeds: customSpeeds, hideSettings } = 
        (cachedSpeeds && cachedHideSettings !== null) 
          ? { speeds: cachedSpeeds, hideSettings: cachedHideSettings }
          : await getCustomSpeeds();
      // If we're in "reset to original" mode, remove all custom speed items and ensure only default speeds are visible
      if (isResetToOriginal) {
        // Use our dedicated reset function
        resetToOriginalSpeeds(menuUl);
        isProcessing = false;
        return;
      }
      // Get all existing custom speed items (those with data-value attribute and class indicating they are custom)
      const existingCustomItems = menuUl.querySelectorAll('li[data-value].bilibili-speed-custom');
      // Create a set of current speed values for quick lookup
      const currentSpeedValues = new Set(customSpeeds.map(speed => 
        parseFloat(speed.value).toFixed(2)
      ));
      // Remove existing custom speed items that are no longer in the list
      let itemsRemoved = false;
      existingCustomItems.forEach(item => {
        const itemValue = item.getAttribute('data-value');
        const normalizedItemValue = parseFloat(itemValue).toFixed(2);
        if (!currentSpeedValues.has(normalizedItemValue)) {
          item.remove();
          itemsRemoved = true;
        }
      });
      // Track if we've added any speeds
      let speedsAdded = false;
      // Add each custom speed to the menu
      for (const speed of customSpeeds) {
        // Check if the speed option already exists to avoid duplicates
        if (!menuUl.querySelector(`li[data-value="${speed.value}"]`)) {
          const li = document.createElement('li');
          li.className = 'bpx-player-ctrl-playbackrate-menu-item bilibili-speed-custom'; // Add custom class
          li.setAttribute('data-value', speed.value);
          li.textContent = speed.label;
          // Insert in the correct position to maintain descending order
          insertSpeedInOrder(menuUl, li, speed.value);
          speedsAdded = true;
        }
      }
      // Apply hide/show settings to all speed options (both default and custom)
      // Only apply hide settings if we're not in reset to original mode
      if (!isResetToOriginal) {
        applyHideSettings(menuUl, hideSettings);
      }
      // Attach event listeners to all speed options (both existing and new)
      attachEventListeners(menuUl);
      // Update cache
      cachedHideSettings = hideSettings;
    } catch (error) {
      console.error('Bilibili Speed Controller: Error updating custom playback speeds', error);
    } finally {
      isProcessing = false;
    }
  }

  // Function to insert speed in the correct position to maintain descending order
  function insertSpeedInOrder(menuUl, newElement, newValue) {
    // Ensure the new element has the custom class
    if (!newElement.classList.contains('bilibili-speed-custom')) {
      newElement.classList.add('bilibili-speed-custom');
    }
    const allItems = menuUl.querySelectorAll('li[data-value]');
    const newValueFloat = parseFloat(newValue);
    // Find the correct position
    let inserted = false;
    for (let i = 0; i < allItems.length; i++) {
      const itemValue = parseFloat(allItems[i].getAttribute('data-value'));
      if (newValueFloat > itemValue) {
        menuUl.insertBefore(newElement, allItems[i]);
        inserted = true;
        break;
      }
    }
    // If not inserted, append to the end
    if (!inserted) {
      menuUl.appendChild(newElement);
    }
  }

  // Function to apply hide/show settings to all speed options
  function applyHideSettings(menuUl, hideSettings) {
    // Apply settings to all speed options
    // In reset to original mode, we need to handle default speed elements from our cache
    if (isResetToOriginal && Object.keys(defaultSpeedElements).length > 0) {
      // Apply hide settings to cached default speed elements
      Object.keys(defaultSpeedElements).forEach(normalizedValue => {
        const item = defaultSpeedElements[normalizedValue];
        // Always show the default 1.0 speed
        if (normalizedValue === '1.00' || normalizedValue === '1') {
          item.style.display = '';
          return;
        }
        // Check if this speed should be hidden
        if (hideSettings[normalizedValue]) {
          // But don't hide the active speed
          if (!cachedActiveSpeed || parseFloat(cachedActiveSpeed).toFixed(2) !== normalizedValue) {
            item.style.display = 'none';
          } else {
            item.style.display = '';
          }
        } else {
          item.style.display = '';
        }
      });
    }
    // Apply settings to all speed options in the menu
    const allSpeedItems = menuUl.querySelectorAll('li[data-value]');
    allSpeedItems.forEach(item => {
      const speedValue = item.getAttribute('data-value');
      const normalizedValue = parseFloat(speedValue).toFixed(2);
      // Always show the default 1.0 speed
      // Handle both "1.00" and "1" formats
      if (normalizedValue === '1.00' || normalizedValue === '1') {
        item.style.display = '';
        return;
      }
      // Check if this speed should be hidden
      if (hideSettings[normalizedValue]) {
        // But don't hide the active speed
        if (!cachedActiveSpeed || parseFloat(cachedActiveSpeed).toFixed(2) !== normalizedValue) {
          item.style.display = 'none';
        } else {
          item.style.display = '';
        }
      } else {
        item.style.display = '';
      }
    });
  }

  // Function to attach event listeners to speed options
  function attachEventListeners(menuUl) {
    const allSpeedItems = menuUl.querySelectorAll('.bpx-player-ctrl-playbackrate-menu-item');
    allSpeedItems.forEach(item => {
      // Check if we've already attached an event listener to this item
      if (!item.hasAttribute('data-speed-listener')) {
        // Mark that we've attached a listener
        item.setAttribute('data-speed-listener', 'true');
        item.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          const speedValue = this.getAttribute('data-value');
          if (speedValue) {
            // Find the video element and set playback rate
            const video = document.querySelector('video');
            if (video) {
              video.playbackRate = parseFloat(speedValue);
            }
            // Update UI to show active state
            allSpeedItems.forEach(i => i.classList.remove('bpx-state-active'));
            this.classList.add('bpx-state-active');
            // Update the cached active speed
            cachedActiveSpeed = speedValue;
            // Update the playback rate display
            const playbackRateControl = document.querySelector('[class*="bpx-player-ctrl-playbackrate"]');
            if (playbackRateControl) {
              const resultElement = playbackRateControl.querySelector('.bpx-player-ctrl-playbackrate-result');
              if (resultElement) {
                resultElement.textContent = `${speedValue}x`;
              }
            }
          }
        });
      }
    });
  }

  // Function to handle speed updates from options page
  function handleSpeedUpdates(data) {
    // Update the cache
    if (data.speeds) {
      cachedSpeeds = data.speeds;
    }
    if (data.hideSettings) {
      cachedHideSettings = data.hideSettings;
    }
    // Check if this is a reset to original
    if (data.action === 'resetToOriginal') {
      isResetToOriginal = true;
      // Also clear the cache immediately
      cachedSpeeds = [];
      cachedHideSettings = {};
      // Process immediately without delay for reset to original
      addCustomPlaybackSpeeds();
      return;
    } else if (data.action === 'speedsUpdated') {
      isResetToOriginal = false;
      // Clear the default speed elements cache when exiting reset mode
      defaultSpeedElements = {};
      // Process the updated speeds immediately
      // Use a small delay to ensure any storage changes are processed first
      setTimeout(() => {
        addCustomPlaybackSpeeds();
      }, 10);
    } else if (data.action === 'hideSettingsChanged') {
      // For hide settings changes, we don't exit reset mode
      // Just update the hide settings and reapply them immediately
      // Find the playback rate control element
      const playbackRateControl = document.querySelector('[class*="bpx-player-ctrl-playbackrate"]');
      if (playbackRateControl) {
        // Find the menu UL element
        const menuUl = playbackRateControl.querySelector('ul.bpx-player-ctrl-playbackrate-menu');
        if (menuUl && data.hideSettings) {
          // Apply hide settings immediately
          applyHideSettings(menuUl, data.hideSettings);
        }
      }
    }
    // For hideSettingsChanged, we've already applied the settings immediately
    // For other actions, we don't need the additional setTimeout since we're already handling them above
  }

  // Listen for messages from the options page
  if (chrome && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'speedsUpdated' || request.action === 'hideSettingsChanged' || request.action === 'resetToOriginal') {
        handleSpeedUpdates(request);
      } else if (request.action === 'getActiveSpeed') {
        // Send the current active speed back to the options page
        const activeSpeed = getActiveSpeed();
        sendResponse({ activeSpeed: activeSpeed });
        return true;
      }
      // Send response to prevent errors
      sendResponse({status: "ok"});
      return true;
    });
  }

  // Improved observer that watches specifically for player changes
  function initObserver() {
    // Disconnect existing observer if any
    if (observer) {
      observer.disconnect();
    }
    // Create a more targeted observer that watches for the player container
    const playerContainer = document.getElementById('bilibili-player') || document.querySelector('[class*="bpx-player"]');
    if (playerContainer) {
      observer = new MutationObserver(function(mutations) {
        let shouldUpdate = false;
        // Check if any relevant changes occurred
        for (let mutation of mutations) {
          if (mutation.type === 'childList') {
            // Check if playback rate control was added/modified
            if (mutation.addedNodes.length > 0) {
              for (let node of mutation.addedNodes) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                  if (node.classList && node.classList.contains('bpx-player-ctrl-playbackrate') ||
                      node.querySelector && node.querySelector('[class*="bpx-player-ctrl-playbackrate"]')) {
                    shouldUpdate = true;
                    break;
                  }
                }
              }
            }
            if (shouldUpdate) break;
          }
        }
        if (shouldUpdate) {
          // Use setTimeout to debounce the update
          setTimeout(addCustomPlaybackSpeeds, 100);
        }
      });
      observer.observe(playerContainer, {
        childList: true,
        subtree: true
      });
    } else {
      // Fallback to observing body but with less frequency
      observer = new MutationObserver(function(mutations) {
        // Only process if we can find the playback rate control
        if (document.querySelector('[class*="bpx-player-ctrl-playbackrate"]')) {
          // Debounce the calls
          setTimeout(addCustomPlaybackSpeeds, 200);
        }
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true
      });
    }
  }

  // Run the function when the page loads
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
      addCustomPlaybackSpeeds();
      initObserver();
    });
  } else {
    addCustomPlaybackSpeeds();
    initObserver();
  }
  
  // Also listen for storage changes to ensure immediate updates
  if (chrome && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'sync' && (changes.customSpeeds || changes.hideSettings)) {
        // Update cache and UI immediately
        if (changes.customSpeeds) {
          cachedSpeeds = changes.customSpeeds.newValue || DEFAULT_SPEEDS;
        }
        if (changes.hideSettings) {
          cachedHideSettings = changes.hideSettings.newValue || {};
        }
        // Reset the reset flag when storage changes, but only if we're not in reset mode
        // If we're in reset mode, we want to keep the flag as true
        if (!isResetToOriginal) {
          isResetToOriginal = false;
          // Clear the default speed elements cache when exiting reset mode
          defaultSpeedElements = {};
          // Only update if we're not in reset mode
          addCustomPlaybackSpeeds();
        } else {
          // In reset mode, we only apply hide settings to existing default speeds
          // We don't want to exit reset mode just because hide settings changed
          addCustomPlaybackSpeeds();
        }
      }
    });
  }
})();