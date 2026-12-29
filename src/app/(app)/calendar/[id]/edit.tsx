import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';

import { EventForm } from '@/components/calendar/EventForm';
import { ErrorState, LoadingState, Screen } from '@/components/ui';
import { useInvalidate } from '@/hooks/queries';
import { qk } from '@/lib/query';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { getEvent } from '@/services/calendar';

export default function EditEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { familyId } = useCurrentFamily();
  const invalidate = useInvalidate();
  const q = useQuery({ queryKey: qk.event(familyId, id), queryFn: () => getEvent(familyId, id) });
  if (q.isPending) return <LoadingState />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return (
    <Screen keyboard>
      <EventForm
        event={q.data}
        onSaved={() => {
          void invalidate('events');
          router.back();
        }}
      />
    </Screen>
  );
}
