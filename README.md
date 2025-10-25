# Bilibili Speed Controller

A browser extension for Chrome and Edge that adds more playback speed options to Bilibili video player.

## Features

- Adds additional playback speeds: 2.5x, 3.0x, 3.25x, 3.5x, 3.75x, and 4.0x by default
- Customize speeds from the extension options
- Automatically sorts speeds in descending order
- No data collection, privacy focused

## Installation

### For Chrome:
1. Open Chrome browser
2. Navigate to `chrome://extensions`
3. Enable "Developer mode" in the top right corner
4. Click "Load unpacked"
5. Select the project root folder (containing manifest.json)
6. The extension will be installed and show an icon in the toolbar

### For Edge:
1. Open Edge browser
2. Navigate to `edge://extensions`
3. Enable "Developer mode" in the bottom left corner
4. Click "Load unpacked"
5. Select the project root folder (containing manifest.json)
6. The extension will be installed and show an icon in the toolbar

## Usage

### Basic Usage:
1. Visit any Bilibili video page
2. Wait for the page to fully load
3. Find the playback speed button in the video player controls (usually shows 1.0x)
4. Click the playback speed button to open the speed menu
5. You'll see the additional speed options
6. Click any of the new speed options to play the video at that speed

### Customizing Speeds:
1. Click the extension icon in the browser toolbar and select "Options"
2. In the options page, enter a speed value you want to add (between 0.05 and 16)
3. Click the "Add Speed" button
4. The new speed will be automatically sorted in descending order
5. If the speed value already exists, you'll get a notification
6. You can also delete custom speeds you don't need

## Packaging the Extension

### For Chrome:
1. In `chrome://extensions`, ensure Developer mode is enabled
2. Click "Package extension"
3. Select the project root directory as the extension root directory
4. Specify a private key file if you have one, otherwise leave blank
5. Click "Package extension"
6. This will generate .crx and .pem files

### For Edge:
1. In `edge://extensions`, ensure Developer mode is enabled
2. Click "Pack extension"
3. Select the project root directory
4. Click "Pack"
5. This will generate .crx and .pem files

## Privacy Policy

This extension does not collect, store, or transmit any personal information or browsing data. See our full [Privacy Policy](PRIVACY_POLICY.md) for details.