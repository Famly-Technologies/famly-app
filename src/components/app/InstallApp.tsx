import Ionicons from '@expo/vector-icons/Ionicons';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Divider, IconButton, ListRow, Sheet, Text, useToast } from '@/components/ui';
import { promptInstall, useInstallMode } from '@/features/pwa/installPrompt';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

type IconName = ComponentProps<typeof Ionicons>['name'];

/** Shared logic: native dialog when the browser offers one, otherwise a sheet with the steps. */
function useInstallFlow() {
  const mode = useInstallMode();
  const { t } = useI18n();
  const { show } = useToast();
  const [sheetOpen, setSheetOpen] = useState(false);

  const start = async () => {
    if (mode === 'prompt') {
      const result = await promptInstall();
      if (result === 'accepted') show(t('pwa.installed'));
      if (result !== 'unavailable') return;
    }
    setSheetOpen(true);
  };

  const sheet = mode === 'none' ? null : <InstallSheet visible={sheetOpen} onClose={() => setSheetOpen(false)} ios={mode === 'ios'} />;
  return { mode, start, sheet };
}

/** Icon button for the Home header, beside Settings. Renders nothing once installed or in the native app. */
export function InstallAppButton() {
  const { t } = useI18n();
  const { mode, start, sheet } = useInstallFlow();
  if (mode === 'none') return null;
  return (
    <>
      <IconButton icon="download-outline" accessibilityLabel={t('pwa.install')} onPress={() => void start()} filled />
      {sheet}
    </>
  );
}

/** Row (plus trailing divider) for a Settings card. Renders nothing once installed or in the native app. */
export function InstallAppRow() {
  const { t } = useI18n();
  const { mode, start, sheet } = useInstallFlow();
  if (mode === 'none') return null;
  return (
    <>
      <ListRow icon="download-outline" title={t('pwa.installTitle')} subtitle={t('pwa.installSubtitle')} chevron onPress={() => void start()} />
      <Divider />
      {sheet}
    </>
  );
}

function InstallSheet({ visible, onClose, ios }: { visible: boolean; onClose: () => void; ios: boolean }) {
  const { t } = useI18n();
  const steps: { icon: IconName; text: string }[] = ios
    ? [
        { icon: 'share-outline', text: t('pwa.iosStep1') },
        { icon: 'add-circle-outline', text: t('pwa.iosStep2') },
        { icon: 'checkmark-circle-outline', text: t('pwa.iosStep3') },
      ]
    : [
        { icon: 'ellipsis-vertical', text: t('pwa.otherStep1') },
        { icon: 'download-outline', text: t('pwa.otherStep2') },
        { icon: 'checkmark-circle-outline', text: t('pwa.otherStep3') },
      ];

  return (
    <Sheet visible={visible} onClose={onClose} title={t('pwa.installTitle')}>
      <Text tone="muted">{t('pwa.why')}</Text>
      <View style={styles.steps}>
        {steps.map((s, i) => (
          <Step key={s.icon} n={i + 1} icon={s.icon} text={s.text} />
        ))}
      </View>
      <Text variant="caption" tone="subtle">
        {ios ? t('pwa.iosHint') : t('pwa.otherHint')}
      </Text>
      <Button title={t('pwa.gotIt')} onPress={onClose} />
    </Sheet>
  );
}

function Step({ n, icon, text }: { n: number; icon: IconName; text: string }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.step}>
      <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <Text style={styles.flex}>
        <Text variant="bodyStrong">{n}. </Text>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  steps: { gap: spacing.md },
  step: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  badge: { width: 40, height: 40, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
});
