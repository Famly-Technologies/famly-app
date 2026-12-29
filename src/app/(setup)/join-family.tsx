import { router, useLocalSearchParams } from 'expo-router';

import { AuthHeader } from '@/components/app/AuthHeader';
import { JoinFamilyForm } from '@/components/family/JoinFamilyForm';
import { Screen } from '@/components/ui';
import { useI18n } from '@/providers/I18nProvider';

export default function JoinFamily() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { t } = useI18n();
  return (
    <Screen keyboard>
      <AuthHeader icon="enter" title={t('setup.joinFamily')} subtitle={t('setup.joinFamilyDesc')} />
      <JoinFamilyForm initialCode={code} onDone={() => router.replace('/')} />
    </Screen>
  );
}
