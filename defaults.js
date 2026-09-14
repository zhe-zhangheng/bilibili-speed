(function() {
  'use strict';

const speedValues = '0.5, 0.75, 1.0, 1.5, 2.0, 2.5, 3.0, 4.0, 8.0, 16.0'.split(', ');
const speeds = Object.freeze(speedValues.map(value => Object.freeze({ value, label: `${value}x` })));

const settingsVersion = 2;

function speedKey(value) {
  const speed = Number.parseFloat(value);
  return Number.isFinite(speed) ? speed.toFixed(2) : null;
}

function migrateSettings(settings) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings) || Number(settings.settingsVersion) >= settingsVersion) {
    return settings;
  }

  const storedSpeeds = Array.isArray(settings.displaySpeeds)
    ? settings.displaySpeeds
    : Array.isArray(settings.customSpeeds) ? settings.customSpeeds : [];
  const speedsByKey = new Map(storedSpeeds.map(speed => [speedKey(speed && speed.value), speed]).filter(([key]) => key));
  const displaySpeeds = speeds.map(speed => speedsByKey.get(speedKey(speed.value)) || speed);
  const defaultKeys = new Set(displaySpeeds.map(speed => speedKey(speed.value)));
  displaySpeeds.push(...storedSpeeds.filter(speed => !defaultKeys.has(speedKey(speed && speed.value))));

  return {
    ...settings,
    displaySpeeds,
    settingsVersion
  };
}

globalThis.BILIBILI_SPEED_DEFAULTS = Object.freeze({
  settingsVersion,
  minSpeed: 0.25,
  maxSpeed: 16,
  defaultSpeed: '1.0',
  speeds,
  bilibiliSpeeds: Object.freeze(['0.5', '0.75', '1.0', '1.25', '1.5', '2.0']),
  shortcuts: Object.freeze({
    up: 'NumpadAdd',
    down: 'NumpadSubtract',
    default: 'NumpadMultiply'
  }),
  migrateSettings
});
})();
