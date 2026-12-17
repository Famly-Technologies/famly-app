import { zodResolver } from '@hookform/resolvers/zod';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useController, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { FormTextField } from '@/components/form/FormFields';
import { Button, ChipGroup, Text, useToast } from '@/components/ui';
import { APP_TIMEZONE } from '@/lib/dates';
import { qk } from '@/lib/query';
import { profileSchema, type ProfileValues } from '@/lib/validation';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { updateProfile } from '@/services/profile';
import { removeImages, uploadImage, type PickedImage } from '@/services/storage';
import { radius, spacing } from '@/theme/tokens';
import type { ProfileRow } from '@/types/database';

import { PhotoPicker } from './PhotoPicker';

/** Shared by first-run profile setup and Settings → Edit profile. */
export function ProfileForm({ profile, submitLabel, onSaved }: { profile: ProfileRow; submitLabel: string; onSaved?: () => void }) {
  const { t, setLanguage } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const [photo, setPhoto] = useState<PickedImage | null>(null);
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      fullName: profile.full_name,
      preferredLanguage: profile.preferred_language,
      currency: profile.currency || 'MYR',
      timezone: profile.timezone || APP_TIMEZONE,
    },
  });
  const lang = useController({ control, name: 'preferredLanguage' });
  const fullName = useWatch({ control, name: 'fullName' });

  const onSubmit = handleSubmit(async (values) => {
    try {
      let avatarPath = profile.avatar_path;
      if (photo) {
        avatarPath = await uploadImage('avatars', profile.id, photo);
        if (profile.avatar_path) await removeImages('avatars', [profile.avatar_path]).catch(() => undefined);
      }
      const updated = await updateProfile(profile.id, {
        full_name: values.fullName.trim(),
        preferred_language: values.preferredLanguage,
        currency: values.currency,
        timezone: values.timezone,
        avatar_path: avatarPath,
        onboarded_at: profile.onboarded_at ?? new Date().toISOString(),
      });
      setLanguage(updated.preferred_language);
      client.setQueryData(qk.profile(profile.id), updated);
      await client.invalidateQueries({ predicate: (q) => q.queryKey[1] === 'members' });
      onSaved?.();
    } catch (e) {
      toast.showError(e);
    }
  });

  return (
    <View style={styles.form}>
      <PhotoPicker name={fullName} picked={photo} existingPath={profile.avatar_path} onPicked={setPhoto} />
      <FormTextField control={control} name="fullName" label={t('auth.fullName')} icon="person-outline" autoComplete="name" />
      <View style={styles.block}>
        <Text variant="label" tone="muted">
          {t('setup.language')}
        </Text>
        <ChipGroup
          value={lang.field.value}
          onChange={(v) => {
            lang.field.onChange(v);
            setLanguage(v);
          }}
          options={[
            { value: 'en', label: t('languages.en') },
            { value: 'ms', label: t('languages.ms') },
          ]}
        />
      </View>
      {/* Fixed for now (Malaysia only): shown as information, not as inputs. */}
      <FixedSettings
        rows={[
          { icon: 'cash-outline', label: t('setup.currency'), value: 'MYR (RM)' },
          { icon: 'time-outline', label: t('setup.timezone'), value: 'Kuala Lumpur (GMT+8)' },
        ]}
      />
      <Button title={submitLabel} size="lg" onPress={() => void onSubmit()} loading={isSubmitting} fullWidth />
    </View>
  );
}

function FixedSettings({ rows }: { rows: { icon: 'cash-outline' | 'time-outline'; label: string; value: string }[] }) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.fixed, { borderColor: colors.border }]}>
      {rows.map((row) => (
        <View key={row.label} style={styles.fixedRow}>
          <Ionicons name={row.icon} size={18} color={colors.textMuted} />
          <Text tone="muted" style={styles.fixedLabel}>
            {row.label}
          </Text>
          <Text variant="bodyStrong" numberOfLines={1} style={styles.fixedValue}>
            {row.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  block: { gap: spacing.sm },
  fixed: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.md },
  fixedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  fixedLabel: { flexShrink: 0 },
  fixedValue: { flex: 1, textAlign: 'right' },
});
