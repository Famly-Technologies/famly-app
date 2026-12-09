import { router, useLocalSearchParams } from 'expo-router';

import { EventForm } from '@/components/calendar/EventForm';
import { Screen, useToast } from '@/components/ui';
import { useInvalidate } from '@/hooks/queries';
import { isDateString } from '@/lib/dates';
import { useI18n } from '@/providers/I18nProvider';

export default function NewEventScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const invalidate = useInvalidate();
  const { show } = useToast();
  const { t } = useI18n();
  return (
    <Screen keyboard>
      <EventForm
        event={null}
        initialDate={date && isDateString(date) ? date : undefined}
        onSaved={() => {
          void invalidate('events', 'activity');
          show(t('common.saved'));
          router.back();
        }}
      />
    </Screen>
  );
}
