import { StyleSheet } from 'react-native';

import { Card, Text } from '@/components/ui';
import { useI18n } from '@/providers/I18nProvider';
import { spacing } from '@/theme/tokens';

/** What to know before being in more than one family: records and Plus stay separate. */
export function AnotherFamilyNote() {
  const { t } = useI18n();
  return (
    <Card tone="soft" style={styles.card}>
      <Text variant="bodyStrong">{t('family.separateTitle')}</Text>
      <Text variant="caption" tone="muted">
        {t('family.separateBody')}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({ card: { gap: spacing.xs } });
