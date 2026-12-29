export type Bucket = 'avatars' | 'family-images';

export interface PickedImage {
  uri: string;
  mimeType: string;
}

export interface PhotoSource {
  uri: string;
  cacheKey?: string;
}
