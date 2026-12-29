import Ionicons from '@expo/vector-icons/Ionicons';
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Avatar, Card, Divider, ListRow, Sheet, Text, useToast } from '@/components/ui';
import { MAX_FAMILIES } from '@/features/family/activeFamily';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { spacing } from '@/theme/tokens';
import type { MyFamily } from '@/services/family';

/** Bottom sheet: switch family, open the current one's settings, or add another. */
export function FamilySwitcher({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { show, showError } = useToast();
  const { families, familyId, switchFamily } = useCurrentFamily();
  const [switching, setSwitching] = useState<string | null>(null);

  const open = (href: Href) => {
    onClose();
    router.push(href);
  };

  const choose = async (next: MyFamily) => {
    if (switching) return;
    if (next.id === familyId) return onClose();
    setSwitching(next.id);
    try {
      await switchFamily(next.id);
      onClose();
      router.replace('/home');
      show(t('family.switched', { name: next.name }));
    } catch (e) {
      showError(e);
    } finally {
      setSwitching(null);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={t('family.yourFamilies')}>
      <Card padded={false}>
        {families.map((f, i) => (
          <View key={f.id}>
            {i > 0 ? <Divider /> : null}
            <ListRow
              left={<Avatar name={f.name} path={f.avatarPath} bucket="family-images" size={40} seed={f.id} />}
              title={f.name}
              subtitle={`${t(`family.${f.role}`)} · ${t('family.people', { count: f.memberCount })}`}
              right={
                switching === f.id ? (
                  <ActivityIndicator color={colors.primary} />
                ) : f.id === familyId ? (
                  <Ionicons name="checkmark-circle" size={22} color={colors.primary} accessibilityLabel={t('family.openNow')} />
                ) : undefined
              }
              onPress={() => void choose(f)}
            />
          </View>
        ))}
      </Card>
      <Card padded={false}>
        <ListRow icon="settings-outline" title={t('home.familySettings')} chevron onPress={() => open('/family')} />
        {families.length < MAX_FAMILIES ? (
          <>
            <Divider />
            <ListRow icon="add-outline" title={t('family.createAnother')} chevron onPress={() => open('/family/create')} />
            <Divider />
            <ListRow icon="enter-outline" title={t('family.joinAnother')} chevron onPress={() => open('/family/join')} />
          </>
        ) : null}
      </Card>
      <Text variant="caption" tone="muted" style={styles.note}>
        {families.length < MAX_FAMILIES ? t('family.limitNote', { max: MAX_FAMILIES }) : t('family.limitReached', { max: MAX_FAMILIES })}
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({ note: { marginTop: -spacing.xs } });
