import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

import type { Bucket, PhotoSource, PickedImage } from './photoTypes';

/** Also listed in public/sw.js, which deletes caches it does not know. */
const PHOTO_CACHE = 'famly-photos-v1';
const PHOTO_LIMIT = 60;
/** Shown at 104 px at most, so this is sharp on 3x screens with room to spare. */
const UPLOAD_MIN_SIDE = 512;

/** Every upload gets a new path, so a photo at a given path never changes. */
export const PHOTO_STALE_MS = Infinity;

const keyOf = (bucket: Bucket, path: string) => `/__photos/${bucket}/${path}`;

/** Null when the browser has no Cache Storage (e.g. some private modes): photos then load from the server. */
async function openCache(): Promise<Cache | null> {
  if (typeof caches === 'undefined') return null;
  return caches.open(PHOTO_CACHE).catch(() => null);
}

/**
 * Web: the photo kept on this device, else downloaded once and kept. A signed URL
 * would not do: it differs on every launch, so the browser would never reuse its copy.
 */
export async function loadPhoto(bucket: Bucket, path: string): Promise<PhotoSource> {
  const cache = await openCache();
  const key = keyOf(bucket, path);
  const hit = await cache?.match(key).catch(() => undefined);
  if (hit) return { uri: URL.createObjectURL(await hit.blob()) };

  const { data, error } = await supabase.storage.from(bucket).download(path);
  if (error) throw toAppError(error);
  if (cache) {
    // Storage full or blocked: the photo still shows, it is just not kept.
    await cache
      .put(key, new Response(data, { headers: { 'Content-Type': data.type } }))
      .then(async () => {
        const keys = await cache.keys();
        await Promise.all(keys.slice(0, Math.max(0, keys.length - PHOTO_LIMIT)).map((k) => cache.delete(k)));
      })
      .catch(() => undefined);
  }
  return { uri: URL.createObjectURL(data) };
}

/** Removes every photo kept on this device (on sign-out). */
export async function clearPhotos(): Promise<void> {
  if (typeof caches === 'undefined') return;
  await caches.delete(PHOTO_CACHE).catch(() => undefined);
}

/** Browsers hand over the original camera file (often several MB): scale it down before upload. */
export async function shrinkPhoto(image: PickedImage): Promise<PickedImage> {
  try {
    const bitmap = await createImageBitmap(await (await fetch(image.uri)).blob());
    const scale = Math.min(1, UPLOAD_MIN_SIDE / Math.min(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return image;
    ctx.fillStyle = '#FFFFFF'; // JPEG has no transparency
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob ? { uri: URL.createObjectURL(blob), mimeType: 'image/jpeg' } : image;
  } catch {
    return image; // A format this browser cannot decode: upload it unchanged.
  }
}
