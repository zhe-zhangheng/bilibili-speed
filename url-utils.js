(function(root, factory) {
  const api = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  } else {
    root.BILIBILI_SPEED_URLS = Object.freeze(api);
  }
})(globalThis, function() {
  function isSupportedVideoUrl(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.hostname !== 'www.bilibili.com') {
        return false;
      }

      if (url.pathname === '/video' || url.pathname.startsWith('/video/')) {
        return true;
      }

      return url.pathname.startsWith('/list/') && (url.searchParams.has('bvid') || url.searchParams.has('oid'));
    } catch (error) {
      return false;
    }
  }

  return { isSupportedVideoUrl };
});
