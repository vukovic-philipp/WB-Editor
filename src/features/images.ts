const MAX_SIDE = 2560;
const THUMB_SIDE = 400;
const RASTER = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif'];

export interface ProcessedImage {
  blob: Blob;
  thumb: Blob;
  width: number;
  height: number;
  mime: string;
}

export const isSupportedImage = (f: File): boolean =>
  RASTER.includes(f.type) || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f.name);

function draw(bmp: ImageBitmap, maxSide: number): HTMLCanvasElement {
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * scale));
  c.height = Math.max(1, Math.round(bmp.height * scale));
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  return c;
}

function hasAlpha(bmp: ImageBitmap): boolean {
  const c = draw(bmp, 64);
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if ((d[i] ?? 255) < 250) return true;
  return false;
}

const toBlob = (c: HTMLCanvasElement, mime: string): Promise<Blob> =>
  new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encoding failed'))), mime, 0.88),
  );

/**
 * Resizes to at most 2560 px and makes a 400 px thumbnail.
 * Encodes JPEG, or PNG if the image is transparent. Re-encoding also strips scripts and
 * metadata, and turns HEIC (decoded by Safari) into something every browser can show.
 */
export async function processImage(file: File): Promise<ProcessedImage> {
  const bmp = await createImageBitmap(file);
  try {
    const mime = hasAlpha(bmp) ? 'image/png' : 'image/jpeg';
    const main = draw(bmp, MAX_SIDE);
    const thumb = draw(bmp, THUMB_SIDE);
    return {
      blob: await toBlob(main, mime),
      thumb: await toBlob(thumb, mime),
      width: main.width,
      height: main.height,
      mime,
    };
  } finally {
    bmp.close();
  }
}
