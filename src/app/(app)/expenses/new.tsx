import { router } from 'expo-router';

import { ExpenseForm } from '@/components/expenses/ExpenseForm';
import { Screen, useToast } from '@/components/ui';
import { useInvalidate } from '@/hooks/queries';
import { useI18n } from '@/providers/I18nProvider';

export default function NewExpenseScreen() {
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { t } = useI18n();
  return (
    <Screen keyboard>
      <ExpenseForm
        detail={null}
        onSaved={(id) => {
          void invalidate('expenses', 'wallet', 'activity');
          router.replace({ pathname: '/expenses/[id]', params: { id } });
          show(t('common.saved'));
        }}
      />
    </Screen>
  );
}
