import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Screen, Text, TextField } from '@/components/ui';
import { useAction } from '@/hooks/useAction';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { signOut } from '@/services/auth';
import { deleteMyAccount } from '@/services/profile';
import { listFolder, removeImages } from '@/services/storage';
import { spacing } from '@/theme/tokens';

export default function DeleteAccountScreen() {
  const { t } = useI18n();
  const { userId, role, members } = useCurrentFamily();
  const mustTransfer = role === 'OWNER' && members.length > 1;
  const { busy, run } = useAction();
  const [confirm, setConfirm] = useState('');

  const onDelete = () =>
    run(async () => {
      // Remove the user's own photos first (storage is not cascaded by Postgres).
      const files = await listFolder('avatars', userId).catch(() => []);
      if (files.length) await removeImages('avatars', files).catch(() => undefined);
      // Server enforces ownership rules (an owner of a family with other members must transfer first).
      await deleteMyAccount();
      await signOut().catch(() => undefined);
    });

  return (
    <Screen keyboard>
      <View style={styles.body}>
        <Card tone="soft">
          <Text variant="heading">{t('settings.deleteAccountTitle')}</Text>
          <Text tone="muted" style={styles.mt}>
            {t('settings.deleteAccountBody')}
          </Text>
        </Card>
        {mustTransfer ? (
          <Text tone="danger">{t('errors.OWNER_MUST_TRANSFER')}</Text>
        ) : null}
        <TextField label={t('settings.deleteAccountConfirm')} value={confirm} onChangeText={setConfirm} autoCapitalize="characters" autoCorrect={false} />
        <Button
          title={t('settings.deleteAccount')}
          variant="danger"
          icon="trash-outline"
          disabled={mustTransfer || confirm.trim().toUpperCase() !== 'DELETE'}
          loading={busy}
          onPress={() => void onDelete()}
          fullWidth
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg },
  mt: { marginTop: spacing.sm },
});
