import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/providers/ThemeProvider';
import { usePhoto, type Bucket } from '@/services/storage';
import { categoryColors } from '@/theme/tokens';

import { Text } from './Text';

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

function colorFor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return categoryColors[Math.abs(hash) % categoryColors.length];
}

export interface AvatarProps {
  name: string | null | undefined;
  path?: string | null;
  bucket?: Bucket;
  size?: number;
  seed?: string;
  ring?: boolean;
}

export function Avatar({ name, path, bucket = 'avatars', size = 40, seed, ring = false }: AvatarProps) {
  const { colors } = useAppTheme();
  const { data: photo, isError } = usePhoto(bucket, path);
  const [brokenUri, setBrokenUri] = useState<string | null>(null);
  // Coloured initials mean "no photo". While a photo is on its way the circle stays
  // neutral, so one does not flash into the other.
  const showInitials = !path || isError || (!!photo && photo.uri === brokenUri);
  const bg = showInitials ? colorFor(seed ?? name ?? '?') : colors.surfaceAlt;
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={name ?? undefined}
      style={[
        styles.base,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: bg },
        ring && { borderWidth: 2, borderColor: colors.surface },
      ]}>
      {photo && !showInitials ? (
        <Image
          source={photo}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          contentFit="cover"
          onError={() => setBrokenUri(photo.uri)}
        />
      ) : showInitials ? (
        <Text style={{ color: '#FFFFFF', fontSize: size * 0.38, lineHeight: size * 0.46, fontWeight: '700' }}>{initials(name)}</Text>
      ) : null}
    </View>
  );
}

export function AvatarStack({
  people,
  size = 32,
  max = 4,
}: {
  people: { id: string; name: string; avatarPath: string | null }[];
  size?: number;
  max?: number;
}) {
  const { colors } = useAppTheme();
  const shown = people.slice(0, max);
  const extra = people.length - shown.length;
  return (
    <View style={styles.stack}>
      {shown.map((p, i) => (
        <View key={p.id} style={{ marginLeft: i === 0 ? 0 : -size * 0.3 }}>
          <Avatar name={p.name} path={p.avatarPath} size={size} seed={p.id} ring />
        </View>
      ))}
      {extra > 0 ? (
        <View
          style={[
            styles.base,
            styles.extra,
            { width: size, height: size, borderRadius: size / 2, marginLeft: -size * 0.3, backgroundColor: colors.surfaceAlt, borderColor: colors.surface },
          ]}>
          <Text variant="tiny" tone="muted">
            +{extra}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  stack: { flexDirection: 'row', alignItems: 'center' },
  extra: { borderWidth: 2 },
});
