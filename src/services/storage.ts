import { useQuery } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';

import { AppError, toAppError } from '@/lib/errors';
import { qk } from '@/lib/query';
import { supabase } from '@/lib/supabase';

import { loadPhoto, PHOTO_STALE_MS, shrinkPhoto } from './photos';
import type { Bucket, PickedImage } from './photoTypes';

export type { Bucket, PickedImage } from './photoTypes';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Opens the photo library with a square crop. Returns null if cancelled. */
export async function pickImage(): Promise<PickedImage | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new AppError('FORBIDDEN');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.7,
  });
  if (result.canceled || result.assets.length === 0) return null;
  const asset = result.assets[0];
  const mimeType = asset.mimeType && ALLOWED_TYPES.includes(asset.mimeType) ? asset.mimeType : 'image/jpeg';
  return shrinkPhoto({ uri: asset.uri, mimeType });
}

/**
 * Uploads to `<bucket>/<ownerFolder>/<timestamp>.<ext>`. The folder is the
 * user id (avatars) or family id (family-images); storage RLS enforces that
 * users can only write to their own / their family's folder.
 */
export async function uploadImage(bucket: Bucket, ownerFolder: string, image: PickedImage): Promise<string> {
  const ext = image.mimeType === 'image/png' ? 'png' : image.mimeType === 'image/webp' ? 'webp' : 'jpg';
  const path = `${ownerFolder}/${Date.now()}.${ext}`;
  const response = await fetch(image.uri);
  const body = await response.arrayBuffer();
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: image.mimeType, upsert: false });
  if (error) throw toAppError(error);
  return path;
}

export async function removeImages(bucket: Bucket, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  const { error } = await supabase.storage.from(bucket).remove(paths);
  if (error) throw toAppError(error);
}

export async function listFolder(bucket: Bucket, folder: string): Promise<string[]> {
  const { data, error } = await supabase.storage.from(bucket).list(folder, { limit: 100 });
  if (error) throw toAppError(error);
  return (data ?? []).map((f) => `${folder}/${f.name}`);
}

/** A private photo, kept on the device after the first load (see photos.ts / photos.web.ts). */
export function usePhoto(bucket: Bucket, path: string | null | undefined) {
  return useQuery({
    queryKey: qk.photo(bucket, path ?? ''),
    enabled: !!path,
    staleTime: PHOTO_STALE_MS,
    gcTime: Infinity,
    queryFn: () => loadPhoto(bucket, path as string),
  });
}
