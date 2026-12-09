import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { StyleSheet, View } from 'react-native';

import { AuthHeader } from '@/components/app/AuthHeader';
import { PhotoPicker } from '@/components/app/PhotoPicker';
import { FormTextField } from '@/components/form/FormFields';
import { Button, Screen, useToast } from '@/components/ui';
import { qk } from '@/lib/query';
import { familySchema, type FamilyValues } from '@/lib/validation';
import { useFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { createFamily, updateFamily } from '@/services/family';
import { uploadImage, type PickedImage } from '@/services/storage';
import { spacing } from '@/theme/tokens';

export default function CreateFamily() {
  const { t } = useI18n();
  const toast = useToast();
  const client = useQueryClient();
  const { userId } = useFamily();
  const [photo, setPhoto] = useState<PickedImage | null>(null);
  const {
    control,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<FamilyValues>({ resolver: zodResolver(familySchema), defaultValues: { name: '' } });

  const familyName = useWatch({ control, name: 'name' });

  const onSubmit = handleSubmit(async ({ name }) => {
    try {
      const familyId = await createFamily(name);
      if (photo) {
        // Upload after creation: storage policies require family admin rights.
        const path = await uploadImage('family-images', familyId, photo).catch(() => null);
        if (path) await updateFamily(familyId, { avatar_path: path }).catch(() => undefined);
      }
      await client.invalidateQueries({ queryKey: qk.membership(userId ?? '') });
      router.replace('/');
    } catch (e) {
      toast.showError(e);
    }
  });

  return (
    <Screen keyboard>
      <AuthHeader icon="home" title={t('setup.createFamily')} subtitle={t('setup.createFamilyDesc')} />
      <View style={styles.form}>
        <PhotoPicker name={familyName} picked={photo} onPicked={setPhoto} bucket="family-images" />
        <FormTextField control={control} name="name" label={t('setup.familyName')} placeholder={t('setup.familyNamePlaceholder')} icon="people-outline" />
        <Button title={t('setup.create')} size="lg" onPress={() => void onSubmit()} loading={isSubmitting} fullWidth />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: spacing.lg } });
