(function(root, factory) {
  const api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.BILIBILI_SPEED_URLS = Object.freeze(api);
  }
})(globalThis, function() {
  const BILIBILI_DOMAIN = 'bilibili.com';

  function isBilibiliHostname(hostname) {
    const normalized = hostname.toLowerCase();
    return normalized === BILIBILI_DOMAIN || normalized.endsWith(`.${BILIBILI_DOMAIN}`);
  }

  function isSupportedVideoUrl(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && isBilibiliHostname(url.hostname);
    } catch (error) {
      return false;
    }
  }

  return { isSupportedVideoUrl };
});
