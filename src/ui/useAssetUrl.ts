import { useEffect, useState } from 'react';
import { getStore } from '../data';

const cache = new Map<string, string>();

/** Object URL for an image asset. Thumbnail unless `full` is set. */
export function useAssetUrl(assetId: string | null, full: boolean): string | null {
  const key = assetId ? `${assetId}:${full ? 'full' : 'thumb'}` : null;
  const [url, setUrl] = useState<string | null>(key ? (cache.get(key) ?? null) : null);

  useEffect(() => {
    if (!key || !assetId) return setUrl(null);
    const hit = cache.get(key);
    if (hit) return setUrl(hit);
    let alive = true;
    void getStore()
      .getAsset(assetId)
      .then((a) => {
        if (!a || !alive) return;
        const u = URL.createObjectURL(full ? a.blob : a.thumb);
        cache.set(key, u);
        setUrl(u);
      });
    return () => {
      alive = false;
    };
  }, [key, assetId, full]);

  return url;
}
