import { Image } from 'expo-image';

import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

import type { Bucket, PhotoSource, PickedImage } from './photoTypes';

const SIGNED_URL_TTL_SECONDS = 60 * 60;

/** Signed URLs expire, so refresh a little earlier. */
export const PHOTO_STALE_MS = (SIGNED_URL_TTL_SECONDS - 300) * 1000;

/**
 * iOS/Android: a signed URL plus a cache key that does not change with it, so
 * expo-image finds the photo in its disk cache on later launches.
 */
export async function loadPhoto(bucket: Bucket, path: string): Promise<PhotoSource> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error) throw toAppError(error);
  return { uri: data.signedUrl, cacheKey: `${bucket}/${path}` };
}

/** Removes every photo kept on this device (on sign-out). */
export async function clearPhotos(): Promise<void> {
  await Promise.all([Image.clearDiskCache(), Image.clearMemoryCache()]).catch(() => undefined);
}

/** The native picker already crops and compresses. */
export async function shrinkPhoto(image: PickedImage): Promise<PickedImage> {
  return image;
}
