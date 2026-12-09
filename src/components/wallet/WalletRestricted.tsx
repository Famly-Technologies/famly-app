import { EmptyState, Screen } from '@/components/ui';
import { useI18n } from '@/providers/I18nProvider';

/** Shown when family wallet visibility is limited to admins. */
export function WalletRestricted() {
  const { t } = useI18n();
  return (
    <Screen>
      <EmptyState icon="lock-closed-outline" title={t('wallet.restrictedTitle')} message={t('wallet.restrictedBody')} />
    </Screen>
  );
}
