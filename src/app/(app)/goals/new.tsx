import { router } from 'expo-router';

import { GoalForm } from '@/components/goals/GoalForm';
import { GoalsLocked } from '@/components/goals/GoalsLocked';
import { Screen, useToast } from '@/components/ui';
import { WalletRestricted } from '@/components/wallet/WalletRestricted';
import { useInvalidate } from '@/hooks/queries';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';

export default function NewGoalScreen() {
  const { canSeeFinance, entitlements } = useCurrentFamily();
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { t } = useI18n();
  if (!canSeeFinance) return <WalletRestricted />;
  if (!entitlements.savings_goals) return <GoalsLocked />;
  return (
    <Screen keyboard>
      <GoalForm
        goal={null}
        onSaved={(id) => {
          void invalidate('goals', 'activity');
          show(t('common.saved'));
          router.replace({ pathname: '/goals/[id]', params: { id } });
        }}
      />
    </Screen>
  );
}
