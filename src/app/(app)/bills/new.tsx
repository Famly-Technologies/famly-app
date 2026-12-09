import { router } from 'expo-router';

import { BillForm } from '@/components/bills/BillForm';
import { Screen, useToast } from '@/components/ui';
import { useInvalidate } from '@/hooks/queries';
import { useI18n } from '@/providers/I18nProvider';

export default function NewBillScreen() {
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { t } = useI18n();
  return (
    <Screen keyboard>
      <BillForm
        bill={null}
        onSaved={(id) => {
          void invalidate('bills', 'activity');
          show(t('common.saved'));
          router.replace({ pathname: '/bills/[id]', params: { id } });
        }}
      />
    </Screen>
  );
}
