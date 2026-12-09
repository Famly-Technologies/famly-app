import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { PhotoPicker } from '@/components/app/PhotoPicker';
import { FormTextField } from '@/components/form/FormFields';
import { Button, EmptyState, Screen } from '@/components/ui';
import { useAction } from '@/hooks/useAction';
import { familySchema, type FamilyValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { updateFamily } from '@/services/family';
import { removeImages, uploadImage, type PickedImage } from '@/services/storage';
import { spacing } from '@/theme/tokens';

export default function EditFamilyScreen() {
  const { t } = useI18n();
  const { family, familyId, isAdmin, refresh } = useCurrentFamily();
  const { busy, run } = useAction();
  const [photo, setPhoto] = useState<PickedImage | null>(null);
  const { control, handleSubmit } = useForm<FamilyValues>({ resolver: zodResolver(familySchema), defaultValues: { name: family.name } });

  const familyName = useWatch({ control, name: 'name' });

  if (!isAdmin) {
    return (
      <Screen>
        <EmptyState icon="lock-closed-outline" title={t('errors.FORBIDDEN')} />
      </Screen>
    );
  }

  const submit = handleSubmit((v) =>
    run(async () => {
      let avatarPath = family.avatar_path;
      if (photo) {
        avatarPath = await uploadImage('family-images', familyId, photo);
        if (family.avatar_path && family.avatar_path !== avatarPath) await removeImages('family-images', [family.avatar_path]).catch(() => undefined);
      }
      await updateFamily(familyId, { name: v.name.trim(), avatar_path: avatarPath });
      await refresh();
      router.back();
    }),
  );

  return (
    <Screen keyboard>
      <View style={styles.form}>
        <PhotoPicker name={familyName} picked={photo} existingPath={family.avatar_path} onPicked={setPhoto} bucket="family-images" />
        <FormTextField control={control} name="name" label={t('setup.familyName')} placeholder={t('setup.familyNamePlaceholder')} icon="people-outline" maxLength={60} />
        <Button title={t('common.saveChanges')} onPress={() => void submit()} loading={busy} fullWidth size="lg" />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: spacing.lg } });
