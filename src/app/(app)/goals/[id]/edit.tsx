import { router, useLocalSearchParams } from 'expo-router';

import { GoalForm } from '@/components/goals/GoalForm';
import { EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';
import { useGoals, useInvalidate } from '@/hooks/queries';
import { useI18n } from '@/providers/I18nProvider';

export default function EditGoalScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const goals = useGoals();
  const invalidate = useInvalidate();
  if (goals.isPending) return <LoadingState />;
  if (goals.isError) return <ErrorState error={goals.error} onRetry={() => void goals.refetch()} />;
  const goal = goals.data.find((g) => g.id === id);
  if (!goal) {
    return (
      <Screen>
        <EmptyState icon="search-outline" title={t('errors.NOT_FOUND')} />
      </Screen>
    );
  }
  return (
    <Screen keyboard>
      <GoalForm
        goal={goal}
        onSaved={() => {
          void invalidate('goals');
          router.back();
        }}
      />
    </Screen>
  );
}
