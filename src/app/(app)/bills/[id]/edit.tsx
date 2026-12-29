import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';

import { BillForm } from '@/components/bills/BillForm';
import { ErrorState, LoadingState, Screen } from '@/components/ui';
import { useInvalidate } from '@/hooks/queries';
import { qk } from '@/lib/query';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { getBill } from '@/services/bills';

export default function EditBillScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { familyId } = useCurrentFamily();
  const invalidate = useInvalidate();
  const q = useQuery({ queryKey: qk.bill(familyId, id), queryFn: () => getBill(familyId, id) });
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <Screen keyboard>
      <BillForm
        bill={q.data}
        onSaved={() => {
          void invalidate('bills');
          router.back();
        }}
      />
    </Screen>
  );
}
