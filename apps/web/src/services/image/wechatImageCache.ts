const wechatImageCache = new Map<string, string>();
const cacheSizes = new Map<string, number>();
const pendingFetches = new Map<string, Promise<string>>();
const MAX_CACHE_ITEMS = 50;
const MAX_CACHE_SIZE = 30 * 1024 * 1024;
let currentCacheSize = 0;

const touchCache = (url: string, dataUrl: string) => {
  if (wechatImageCache.has(url)) {
    wechatImageCache.delete(url);
  }
  wechatImageCache.set(url, dataUrl);
};

const evictIfNeeded = () => {
  while (
    wechatImageCache.size > MAX_CACHE_ITEMS ||
    currentCacheSize > MAX_CACHE_SIZE
  ) {
    const oldestKey = wechatImageCache.keys().next().value as
      | string
      | undefined;
    if (!oldestKey) break;
    const size = cacheSizes.get(oldestKey) || 0;
    wechatImageCache.delete(oldestKey);
    cacheSizes.delete(oldestKey);
    currentCacheSize = Math.max(0, currentCacheSize - size);
  }
};

export const cacheWeChatImage = (url: string, dataUrl: string) => {
  if (!url || !dataUrl) return;
  const size = dataUrl.length;
  const prevSize = cacheSizes.get(url) || 0;
  currentCacheSize = Math.max(0, currentCacheSize - prevSize) + size;
  cacheSizes.set(url, size);
  touchCache(url, dataUrl);
  evictIfNeeded();
};

export const getCachedWeChatImage = (url: string) => {
  const cached = wechatImageCache.get(url);
  if (cached) {
    touchCache(url, cached);
  }
  return cached;
};

export const isWeChatImageUrl = (url: string) => {
  return /mmbiz\.qpic\.cn/i.test(url);
};

export const fetchWeChatImageOnce = async (
  url: string,
  fetcher: (url: string) => Promise<string>,
) => {
  const cached = wechatImageCache.get(url);
  if (cached) return cached;
  const pending = pendingFetches.get(url);
  if (pending) return pending;
  const promise = fetcher(url)
    .then((dataUrl) => {
      cacheWeChatImage(url, dataUrl);
      pendingFetches.delete(url);
      return dataUrl;
    })
    .catch((error) => {
      pendingFetches.delete(url);
      throw error;
    });
  pendingFetches.set(url, promise);
  return promise;
};
