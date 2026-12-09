import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useController, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { FormTextField } from '@/components/form/FormFields';
import { Button, ChipGroup, Text, TextField, useToast } from '@/components/ui';
import { APP_TIMEZONE } from '@/lib/dates';
import { qk } from '@/lib/query';
import { profileSchema, type ProfileValues } from '@/lib/validation';
import { useI18n } from '@/providers/I18nProvider';
import { updateProfile } from '@/services/profile';
import { removeImages, uploadImage, type PickedImage } from '@/services/storage';
import { spacing } from '@/theme/tokens';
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
      <View style={styles.row}>
        <View style={styles.flex}>
          <TextField label={t('setup.currency')} value="MYR (RM)" editable={false} icon="cash-outline" />
        </View>
        <View style={styles.flex}>
          <TextField label={t('setup.timezone')} value="Kuala Lumpur (GMT+8)" editable={false} icon="time-outline" />
        </View>
      </View>
      <Button title={submitLabel} size="lg" onPress={() => void onSubmit()} loading={isSubmitting} fullWidth />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  block: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
});
