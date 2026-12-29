import { router } from 'expo-router';

import { AuthHeader } from '@/components/app/AuthHeader';
import { CreateFamilyForm } from '@/components/family/CreateFamilyForm';
import { Screen } from '@/components/ui';
import { clearPendingInvite } from '@/features/family/pendingInvite';
import { useI18n } from '@/providers/I18nProvider';

export default function CreateFamily() {
  const { t } = useI18n();
  const onDone = () => {
    // They chose to start their own family: do not offer the invitation again on the next launch.
    void clearPendingInvite();
    router.replace('/');
  };
  return (
    <Screen keyboard>
      <AuthHeader icon="home" title={t('setup.createFamily')} subtitle={t('setup.createFamilyDesc')} />
      <CreateFamilyForm onDone={onDone} />
    </Screen>
  );
}
