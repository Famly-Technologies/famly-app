import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';

import { ExpenseForm } from '@/components/expenses/ExpenseForm';
import { ErrorState, LoadingState, Screen } from '@/components/ui';
import { useInvalidate } from '@/hooks/queries';
import { qk } from '@/lib/query';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { getExpense } from '@/services/expenses';

export default function EditExpenseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { familyId } = useCurrentFamily();
  const invalidate = useInvalidate();
  const q = useQuery({ queryKey: qk.expense(familyId, id), queryFn: () => getExpense(familyId, id) });

  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <Screen keyboard>
      <ExpenseForm
        detail={q.data}
        onSaved={() => {
          void invalidate('expenses', 'wallet', 'activity');
          router.back();
        }}
      />
    </Screen>
  );
}
