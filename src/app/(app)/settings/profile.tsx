import { router } from 'expo-router';

import { ProfileForm } from '@/components/app/ProfileForm';
import { LoadingState, Screen, useToast } from '@/components/ui';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';

export default function EditProfileScreen() {
  const { t } = useI18n();
  const { profile } = useCurrentFamily();
  const { show } = useToast();
  if (!profile) return <LoadingState />;
  return (
    <Screen keyboard>
      <ProfileForm
        profile={profile}
        submitLabel={t('common.saveChanges')}
        onSaved={() => {
          show(t('common.saved'));
          router.back();
        }}
      />
    </Screen>
  );
}
