// Default custom speeds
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

// Language translations
const translations = {
  en: {
    title: "Bilibili Speed Controller",
    subtitle: "Customize your Bilibili video playback speed",
    addSpeedTitle: "Add Custom Playback Speed",
    formattingRulesTitle: "Formatting Rules:",
    rule1: 'Whole numbers will be displayed with one decimal place (e.g., input "5" becomes "5.0x")',
    rule2: 'Decimal numbers keep their format (e.g., input "5.15" becomes "5.15x")',
    speedValueLabel: "Playback Speed Value:",
    speedValuePlaceholder: "Enter speed value (e.g., 2.5)",
    addSpeedButton: "Add Speed",
    currentSpeedsTitle: "All Speed Options",
    currentSpeedsDescription: "Manage visibility and custom speeds",
    loadingText: "Loading...",
    noSpeedsText: "No speed options available.",
    deleteButton: "Delete",
    showButton: "Show",
    hideButton: "Hide",
    defaultSpeed: "(Default)",
    customSpeed: "(Custom)",
    activeSpeed: "(Active)",
    successMessage: speed => `Successfully added speed ${speed}`,
    errorMessage: message => message,
    duplicateSpeedError: speed => `Speed ${speed} already exists.`,
    invalidSpeedError: "Please enter a valid speed value between 0.05 and 16.",
    footerText: "Bilibili Speed Controller &copy; 2025",
    toggleButton: "ZH",
    cannotDeleteActive: "Cannot delete active speed",
    cannotHideActive: "Cannot hide active speed",
    resetToOriginal: "Reset to Original",
    resetToCustom: "Reset to Custom",
    resetToOriginalSuccess: "Successfully reset to original speeds",
    resetToCustomSuccess: "Successfully reset to custom speeds"
  },
  zh: {
    title: "Bilibili Speed Controller",
    subtitle: "自定义您的Bilibili视频播放速度",
    addSpeedTitle: "添加自定义播放速度",
    formattingRulesTitle: "格式化规则：",
    rule1: "整数将显示为带有一位小数的形式（例如，输入\"5\"显示为\"5.0x\"）",
    rule2: "小数保持原有格式（例如，输入\"5.15\"显示为\"5.15x\"）",
    speedValueLabel: "播放速度值：",
    speedValuePlaceholder: "输入速度值（例如：2.5）",
    addSpeedButton: "添加速度",
    currentSpeedsTitle: "所有速度选项",
    currentSpeedsDescription: "管理可见性和自定义速度",
    loadingText: "加载中...",
    noSpeedsText: "暂无速度选项。",
    deleteButton: "删除",
    showButton: "显示",
    hideButton: "隐藏",
    defaultSpeed: "(默认)",
    customSpeed: "(自定义)",
    activeSpeed: "(当前)",
    successMessage: speed => `成功添加速度 ${speed}`,
    errorMessage: message => message,
    duplicateSpeedError: speed => `速度 ${speed} 已存在。`,
    invalidSpeedError: "请输入0.05到16之间的有效速度值。",
    footerText: "Bilibili Speed Controller &copy; 2025",
    toggleButton: "EN",
    cannotDeleteActive: "无法删除当前生效的速度",
    cannotHideActive: "无法隐藏当前生效的速度",
    resetToOriginal: "重置为原版",
    resetToCustom: "重置为自定义",
    resetToOriginalSuccess: "成功重置为原版速度",
    resetToCustomSuccess: "成功重置为自定义速度"
  }
};

// Current language (default to English)
let currentLanguage = 'en';

// Function to format speed value and label
function formatSpeedValue(value) {
  // Convert to float
  const floatValue = parseFloat(value);
  // Format value to always have at least one decimal place
  // If it's a whole number, add .0, otherwise keep as is
  const formattedValue = floatValue % 1 === 0 ? floatValue.toFixed(1) : floatValue.toString();
  const label = formattedValue + 'x';
  return { value: formattedValue, label: label };
}

// Load custom speeds from storage
function loadCustomSpeeds() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(['customSpeeds', 'hideSettings'], (result) => {
      // Check if storage is empty (first-run). Show default custom speeds by default.
      if (result.customSpeeds === undefined && result.hideSettings === undefined) {
        const speeds = DEFAULT_SPEEDS;
        const hideSettings = {};
        resolve({ speeds, hideSettings });
      } else {
        // In normal mode, use custom speeds or default speeds
        const speeds = result.customSpeeds || DEFAULT_SPEEDS;
        const hideSettings = result.hideSettings || {};
        resolve({ speeds, hideSettings });
      }
    });
  });
}

// Save custom speeds to storage
function saveCustomSpeeds(speeds, hideSettings = null) {
  return new Promise((resolve) => {
    const data = {};
    if (speeds !== null) {
      data.customSpeeds = speeds;
    }
    if (hideSettings !== null) {
      data.hideSettings = hideSettings;
    }
    chrome.storage.sync.set(data, () => {
      resolve();
    });
  });
}

// Reset to original speeds (no custom speeds, no hide settings)
function resetToOriginal() {
  return new Promise((resolve) => {
    // Set explicit empty custom speeds and hide settings to mark original mode
    const data = { customSpeeds: [], hideSettings: {} };
    chrome.storage.sync.set(data, () => {
      resolve();
    });
  });
}

// Reset to custom speeds (default custom speeds, no hide settings)
function resetToCustom() {
  return new Promise((resolve) => {
    // Set to default custom speeds and clear hide settings
    const data = {
      customSpeeds: DEFAULT_SPEEDS,
      hideSettings: {}
    };
    chrome.storage.sync.set(data, () => {
      resolve();
    });
  });
}

// Get the active speed from the current tab
function getActiveSpeed() {
  return new Promise((resolve) => {
    if (chrome && chrome.tabs) {
      // Query the active tab
      chrome.tabs.query({active: true, currentWindow: true}, function(tabs) {
        if (tabs && tabs[0]) {
          // Send message to get the active speed
          chrome.tabs.sendMessage(tabs[0].id, {action: 'getActiveSpeed'}).then(response => {
            resolve(response ? response.activeSpeed : null);
          }).catch(err => {
            console.error('Could not get active speed from content script:', err);
            resolve(null);
          });
        } else {
          resolve(null);
        }
      });
    } else {
      resolve(null);
    }
  });
}

// Add a new speed
async function addSpeed() {
  const speedInput = document.getElementById('speedValue');
  const messageDiv = document.getElementById('message');
  const speedValue = parseFloat(speedInput.value);
  // Validate input
  if (isNaN(speedValue) || speedValue < 0.05 || speedValue > 16) {
    showMessage(translations[currentLanguage].invalidSpeedError, 'error');
    return;
  }
  // Format the speed value and label
  const formattedSpeed = formatSpeedValue(speedValue);
  // Load existing speeds
  const { speeds, hideSettings } = await loadCustomSpeeds();
  // Check if speed already exists
  if (speeds.some(speed => parseFloat(speed.value).toFixed(2) === parseFloat(formattedSpeed.value).toFixed(2))) {
    showMessage(translations[currentLanguage].duplicateSpeedError(formattedSpeed.label), 'error');
    return;
  }
  // Add new speed and sort in descending order
  speeds.push(formattedSpeed);
  // Sort speeds in descending order
  speeds.sort((a, b) => parseFloat(b.value) - parseFloat(a.value));
  // Save to storage
  await saveCustomSpeeds(speeds, hideSettings);
  // Update UI
  speedInput.value = '';
  showMessage(translations[currentLanguage].successMessage(formattedSpeed.label), 'success');
  renderSpeedList(speeds, hideSettings);
  // Notify content scripts about the change
  notifyContentScripts({ action: 'speedsUpdated', speeds: speeds, hideSettings: hideSettings });
}

// Delete a speed
async function deleteSpeed(speedValue) {
  try {
    // Check if this is the active speed
    const activeSpeed = await getActiveSpeed();
    if (activeSpeed && parseFloat(activeSpeed).toFixed(2) === parseFloat(speedValue).toFixed(2)) {
      // Show error message and prevent deletion
      const t = translations[currentLanguage];
      showMessage(t.cannotDeleteActive, 'error');
      return;
    }
    // Load existing speeds
    const { speeds, hideSettings } = await loadCustomSpeeds();
    // Find the speed to delete
    const speedToDelete = speeds.find(speed => 
      parseFloat(speed.value).toFixed(2) === parseFloat(speedValue).toFixed(2)
    );
    // Filter out the speed to delete
    const filteredSpeeds = speeds.filter(speed => 
      parseFloat(speed.value).toFixed(2) !== parseFloat(speedValue).toFixed(2)
    );
    // Save to storage and wait for it to complete
    await saveCustomSpeeds(filteredSpeeds, hideSettings);
    // Show success message
    if (speedToDelete) {
      const t = translations[currentLanguage];
      showMessage(`${t.deleteButton} ${speedToDelete.label} ${t.successMessage('')}`, 'success');
    }
    // Re-render the list with the filtered speeds
    renderSpeedList(filteredSpeeds, hideSettings);
    // Notify content scripts about the change
    notifyContentScripts({ action: 'speedsUpdated', speeds: filteredSpeeds, hideSettings: hideSettings });
  } catch (error) {
    console.error('Error deleting speed:', error);
    const t = translations[currentLanguage];
    showMessage(t.errorMessage('Error deleting speed'), 'error');
  }
}

// Toggle hide/show setting for a speed
async function toggleSpeedVisibility(speedValue) {
  try {
    // Check if this is the active speed
    const activeSpeed = await getActiveSpeed();
    if (activeSpeed && parseFloat(activeSpeed).toFixed(2) === parseFloat(speedValue).toFixed(2)) {
      // Show error message and prevent hiding
      const t = translations[currentLanguage];
      showMessage(t.cannotHideActive, 'error');
      return;
    }
    // Load existing settings
    const { speeds, hideSettings } = await loadCustomSpeeds();
    
    // Check if we're in reset to original mode: explicit empty arrays/objects mark original mode
    const isResetToOriginal = speeds && speeds.length === 0 && hideSettings && Object.keys(hideSettings).length === 0;
    
    // Toggle the hide setting for this speed
    const normalizedValue = parseFloat(speedValue).toFixed(2);
    hideSettings[normalizedValue] = !hideSettings[normalizedValue];
    
    // Save to storage
    if (isResetToOriginal) {
      // In reset to original mode, we should preserve the empty speeds array
      await saveCustomSpeeds([], hideSettings);
      // Update UI with empty speeds array to maintain reset mode
      renderSpeedList([], hideSettings);
      // Notify content scripts about the change
      notifyContentScripts({ action: 'hideSettingsChanged', hideSettings: hideSettings });
    } else {
      // In normal mode, save both speeds and hideSettings
      await saveCustomSpeeds(speeds, hideSettings);
      // Update UI
      renderSpeedList(speeds, hideSettings);
      // Notify content scripts about the change
      notifyContentScripts({ action: 'hideSettingsChanged', hideSettings: hideSettings });
    }
  } catch (error) {
    console.error('Error toggling speed visibility:', error);
    const t = translations[currentLanguage];
    showMessage(t.errorMessage('Error saving visibility setting'), 'error');
  }
}

// Reset to original speeds
async function resetToOriginalSpeeds() {
  try {
    // Reset storage
    await resetToOriginal();
    // Show success message
    const t = translations[currentLanguage];
    showMessage(t.resetToOriginalSuccess, 'success');
    // Re-render the list with default settings
    renderSpeedList([], {});
    // Notify content scripts about the change with a specific reset action
    notifyContentScripts({ action: 'resetToOriginal', speeds: [], hideSettings: {} });
  } catch (error) {
    console.error('Error resetting to original speeds:', error);
    const t = translations[currentLanguage];
    showMessage(t.errorMessage('Error resetting to original speeds'), 'error');
  }
}

// Reset to custom speeds
async function resetToCustomSpeeds() {
  try {
    // Reset storage to default custom speeds
    await resetToCustom();
    // Show success message
    const t = translations[currentLanguage];
    showMessage(t.resetToCustomSuccess, 'success');
    // Re-render the list with default custom speeds
    renderSpeedList(DEFAULT_SPEEDS, {});
    // Notify content scripts about the change
    notifyContentScripts({ action: 'speedsUpdated', speeds: DEFAULT_SPEEDS, hideSettings: {} });
  } catch (error) {
    console.error('Error resetting to custom speeds:', error);
    const t = translations[currentLanguage];
    showMessage(t.errorMessage('Error resetting to custom speeds'), 'error');
  }
}

// Notify all content scripts about changes
function notifyContentScripts(message) {
  if (chrome && chrome.tabs) {
    // Query all tabs that might be affected
    chrome.tabs.query({url: "*://*.bilibili.com/video/*"}, function(tabs) {
      if (tabs && tabs.length > 0) {
        // Send message to each tab
        tabs.forEach(tab => {
          try {
            chrome.tabs.sendMessage(tab.id, message).then(response => {
            }).catch(err => {
              console.error(`Could not send message to tab ${tab.id}:`, err);
            });
          } catch (err) {
            console.error(`Error sending message to tab ${tab.id}:`, err);
          }
        });
      } else {
        // If no specific tabs found, broadcast to all extension views
        if (chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage(message).catch(err => {
            console.error('Could not broadcast message to extension views:', err);
          });
        }
      }
    });
  } else {
  }
}

// Render the combined speed list with visibility and delete controls
async function renderSpeedList(speeds, hideSettings) {
  const speedListDiv = document.getElementById('speedList');
  const t = translations[currentLanguage];
  if (!speeds || !hideSettings) {
    const result = await loadCustomSpeeds();
    speeds = result.speeds;
    hideSettings = result.hideSettings;
  }
  // Get the active speed
  const activeSpeed = await getActiveSpeed();
  // Check if we're in reset to original mode
  const isResetToOriginal = speeds && speeds.length === 0 && hideSettings && Object.keys(hideSettings).length === 0;
  // Combine default and custom speeds
  let allSpeeds;
  if (isResetToOriginal) {
    // In reset to original mode, only show default Bilibili speeds
    allSpeeds = [
      ...DEFAULT_BILIBILI_SPEEDS.map(value => {
        const formatted = formatSpeedValue(value);
        return { value: formatted.value, label: formatted.label, isDefault: true };
      })
    ];
  } else {
    // In normal mode, show both default Bilibili speeds and custom speeds
    allSpeeds = [
      ...DEFAULT_BILIBILI_SPEEDS.map(value => {
        const formatted = formatSpeedValue(value);
        return { value: formatted.value, label: formatted.label, isDefault: true };
      }),
      ...speeds.map(speed => ({ ...speed, isDefault: false }))
    ];
  }
  // Sort all speeds in descending order
  allSpeeds.sort((a, b) => parseFloat(b.value) - parseFloat(a.value));
  if (allSpeeds.length === 0) {
    speedListDiv.innerHTML = `<p>${t.noSpeedsText}</p>`;
    return;
  }
  speedListDiv.innerHTML = allSpeeds.map(speed => {
    const normalizedValue = parseFloat(speed.value).toFixed(2);
    // In reset to original mode, we still want to show hide state in the options page
    // Check if we're in reset to original mode by checking if customSpeeds is empty
    const isResetMode = speeds.length === 0;
    // Even in reset mode, we should show the current hide state
    const isHidden = hideSettings[normalizedValue] || false;
    const isActive = activeSpeed && parseFloat(activeSpeed).toFixed(2) === normalizedValue;
    const typeLabel = speed.isDefault ? t.defaultSpeed : t.customSpeed;
    const statusLabel = isActive ? t.activeSpeed : '';
    // Determine if buttons should be hidden
    // Hide buttons for 1.0 speed and active speeds
    const hideButtons = (normalizedValue === '1.00') || isActive;
    // Use consistent button labels to prevent width changes
    const toggleButtonText = isHidden ? t.showButton : t.hideButton;
    return `
      <div class="speed-item">
        <span class="speed-value">${speed.label} <span class="speed-type">${typeLabel}</span> ${isActive ? `<span class="speed-active">${statusLabel}</span>` : ''}</span>
        ${!hideButtons ? `
        <div class="speed-actions">
          ${!speed.isDefault ? 
            `<button class="delete-btn" data-value="${speed.value}">${t.deleteButton}</button>` : 
            ''}
          <button class="toggle-btn" data-value="${speed.value}" data-hidden="${isHidden}">
            ${toggleButtonText}
          </button>
        </div>
        ` : ''}
      </div>
    `;
  }).join('');
  // Use requestAnimationFrame to ensure DOM is updated before adding event listeners
  requestAnimationFrame(() => {
    // Add event listeners to delete buttons
    document.querySelectorAll('.delete-btn').forEach(button => {
      // Check if we've already attached an event listener
      if (!button.hasAttribute('data-delete-listener')) {
        // Mark that we've attached a listener
        button.setAttribute('data-delete-listener', 'true');
        button.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          const speedValue = this.getAttribute('data-value');
          deleteSpeed(speedValue);
        });
      }
    });
    // Add event listeners to toggle buttons
    document.querySelectorAll('.toggle-btn').forEach(button => {
      if (!button.hasAttribute('data-toggle-listener')) {
        button.setAttribute('data-toggle-listener', 'true');
        button.addEventListener('click', function(e) {
          e.preventDefault();
          e.stopPropagation();
          const speedValue = this.getAttribute('data-value');
          toggleSpeedVisibility(speedValue);
        });
      }
    });
  });
}

// Show message
function showMessage(text, type) {
  const messageDiv = document.getElementById('message');
  messageDiv.textContent = text;
  messageDiv.className = `message ${type}`;
  // Clear message after 3 seconds
  setTimeout(() => {
    messageDiv.textContent = '';
    messageDiv.className = '';
  }, 3000);
}

// Toggle language
function toggleLanguage() {
  currentLanguage = currentLanguage === 'en' ? 'zh' : 'en';
  const t = translations[currentLanguage];
  // Update UI elements
  document.getElementById('title').textContent = t.title;
  document.getElementById('subtitle').textContent = t.subtitle;
  document.getElementById('add-speed-title').textContent = t.addSpeedTitle;
  document.getElementById('speed-value-label').textContent = t.speedValueLabel;
  document.getElementById('speedValue').placeholder = t.speedValuePlaceholder;
  document.getElementById('addSpeed').textContent = t.addSpeedButton;
  document.getElementById('resetToOriginal').textContent = t.resetToOriginal;
  document.getElementById('resetToCustom').textContent = t.resetToCustom;
  document.getElementById('current-speeds-title').textContent = t.currentSpeedsTitle;
  document.getElementById('current-speeds-description').textContent = t.currentSpeedsDescription;
  document.getElementById('footer-text').innerHTML = t.footerText;
  document.getElementById('languageToggle').textContent = t.toggleButton;
  // Re-render speed list to update button texts
  loadCustomSpeeds().then(result => {
    renderSpeedList(result.speeds, result.hideSettings);
  });
}

// Initialize the options page
document.addEventListener('DOMContentLoaded', async () => {
  // Add event listener to the add button
  document.getElementById('addSpeed').addEventListener('click', addSpeed);
  // Also allow Enter key to add speed
  document.getElementById('speedValue').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      addSpeed();
    }
  });
  // Add event listener for language toggle
  document.getElementById('languageToggle').addEventListener('click', toggleLanguage);
  // Add event listeners for reset buttons
  document.getElementById('resetToOriginal').addEventListener('click', resetToOriginalSpeeds);
  document.getElementById('resetToCustom').addEventListener('click', resetToCustomSpeeds);
  // Load and display current speeds
  const result = await loadCustomSpeeds();
  renderSpeedList(result.speeds, result.hideSettings);
});