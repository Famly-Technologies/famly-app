import { router } from 'expo-router';

import { WalletRestricted } from '@/components/wallet/WalletRestricted';
import { WalletTxForm } from '@/components/wallet/WalletTxForm';
import { Screen, useToast } from '@/components/ui';
import { useInvalidate } from '@/hooks/queries';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';

export default function NewWalletEntryScreen() {
  const { canSeeFinance } = useCurrentFamily();
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { t } = useI18n();
  if (!canSeeFinance) return <WalletRestricted />;
  return (
    <Screen keyboard>
      <WalletTxForm
        tx={null}
        onSaved={() => {
          void invalidate('wallet', 'budgets');
          show(t('common.saved'));
          router.back();
        }}
      />
    </Screen>
  );
}
