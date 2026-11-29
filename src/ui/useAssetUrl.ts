import { useEffect, useState } from 'react';
import { getStore } from '../data';

/** URL for showing an image asset. Thumbnail unless `full` is set. */
export function useAssetUrl(assetId: string | null, full: boolean): string | null {
  const [state, setState] = useState<{ key: string; url: string | null } | null>(null);
  const key = assetId ? `${assetId}:${full}` : null;

  useEffect(() => {
    if (!assetId || !key) return;
    let alive = true;
    void getStore()
      .getAssetUrl(assetId, !full)
      .then((url) => alive && setState({ key, url }))
      .catch(() => alive && setState({ key, url: null }));
    return () => {
      alive = false;
    };
  }, [assetId, full, key]);

  return state && state.key === key ? state.url : null;
}
