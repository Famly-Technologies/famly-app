import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, View } from 'react-native';

import { Avatar, Text, useToast } from '@/components/ui';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { pickImage, type Bucket, type PickedImage } from '@/services/storage';
import { spacing } from '@/theme/tokens';

/** Circular photo picker showing the picked image, else the stored one, else initials. */
export function PhotoPicker({
  name,
  picked,
  existingPath,
  bucket = 'avatars',
  onPicked,
  size = 104,
}: {
  name: string;
  picked: PickedImage | null;
  existingPath?: string | null;
  bucket?: Bucket;
  onPicked: (img: PickedImage) => void;
  size?: number;
}) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const toast = useToast();

  const choose = async () => {
    try {
      const img = await pickImage();
      if (img) onPicked(img);
    } catch {
      toast.show(t('setup.photoPermission'), 'info');
    }
  };

  const hasPhoto = !!picked || !!existingPath;
  return (
    <Pressable
      onPress={choose}
      accessibilityRole="button"
      accessibilityLabel={hasPhoto ? t('setup.changePhoto') : t('setup.addPhoto')}
      style={styles.wrap}>
      <View>
        {picked ? (
          <Image source={{ uri: picked.uri }} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />
        ) : (
          <Avatar name={name || '?'} path={existingPath} bucket={bucket} size={size} />
        )}
        <View style={[styles.badge, { backgroundColor: colors.primary, borderColor: colors.background }]}>
          <Ionicons name="camera" size={16} color={colors.onPrimary} />
        </View>
      </View>
      <Text variant="label" tone="primary">
        {hasPhoto ? t('setup.changePhoto') : t('setup.addPhoto')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: spacing.sm, alignSelf: 'center' },
  badge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
