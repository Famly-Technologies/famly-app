import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { AuthHeader } from '@/components/app/AuthHeader';
import { FormTextField } from '@/components/form/FormFields';
import { Avatar, Button, Card, Screen, Text, useToast } from '@/components/ui';
import { clearPendingInvite } from '@/features/family/pendingInvite';
import { klDateOf } from '@/lib/dates';
import { qk } from '@/lib/query';
import { inviteCodeSchema, type InviteCodeValues } from '@/lib/validation';
import { useFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { acceptInvitation, previewInvitation } from '@/services/family';
import { spacing } from '@/theme/tokens';

interface Preview {
  code: string;
  familyName: string;
  memberCount: number;
  expiresAt: string;
}

export default function JoinFamily() {
  const params = useLocalSearchParams<{ code?: string }>();
  const { t, formatDate } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const { userId } = useFamily();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [joining, setJoining] = useState(false);
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<InviteCodeValues, unknown, { code: string }>({
    resolver: zodResolver(inviteCodeSchema),
    defaultValues: { code: typeof params.code === 'string' ? params.code : '' },
  });

  const onFind = handleSubmit(async ({ code }) => {
    try {
      const p = await previewInvitation(code);
      setPreview({ code, familyName: p.family_name, memberCount: p.member_count, expiresAt: p.expires_at });
    } catch (e) {
      setPreview(null);
      toast.showError(e);
    }
  });

  const onJoin = async () => {
    if (!preview) return;
    setJoining(true);
    try {
      await acceptInvitation(preview.code);
      await clearPendingInvite();
      await client.invalidateQueries({ queryKey: qk.membership(userId ?? '') });
      router.replace('/');
    } catch (e) {
      toast.showError(e);
    } finally {
      setJoining(false);
    }
  };

  return (
    <Screen keyboard>
      <AuthHeader icon="enter" title={t('setup.joinFamily')} subtitle={t('setup.joinFamilyDesc')} />
      <View style={styles.form}>
        <FormTextField
          control={control}
          name="code"
          label={t('setup.inviteCode')}
          placeholder={t('setup.inviteCodePlaceholder')}
          icon="key-outline"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={14}
          onChangeText={() => setPreview(null)}
        />
        {preview ? (
          <Card tone="soft" style={styles.preview}>
            <Avatar name={preview.familyName} size={56} />
            <Text variant="heading" align="center">
              {t('setup.joinConfirm', { name: preview.familyName })}
            </Text>
            <Text variant="caption" tone="muted" align="center">
              {t('setup.memberCount', { count: preview.memberCount, date: formatDate(klDateOf(preview.expiresAt)) })}
            </Text>
            <Button title={t('setup.join')} onPress={onJoin} loading={joining} fullWidth />
          </Card>
        ) : (
          <Button title={t('setup.findFamily')} size="lg" icon="search" onPress={() => void onFind()} loading={isSubmitting} fullWidth />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  preview: { alignItems: 'center', gap: spacing.sm },
});
