import { StyleSheet, View } from 'react-native';

import { ActivityItem } from '@/components/app/ItemCards';
import { Card, Divider, EmptyState, ErrorState, Screen, SkeletonList } from '@/components/ui';
import { useActivity } from '@/hooks/queries';
import { useI18n } from '@/providers/I18nProvider';

export default function ActivityScreen() {
  const { t } = useI18n();
  const activity = useActivity(100);
  const items = activity.data ?? [];
  return (
    <Screen refreshing={activity.isRefetching} onRefresh={() => void activity.refetch()}>
      {activity.isPending ? (
        <SkeletonList rows={6} />
      ) : activity.isError ? (
        <ErrorState error={activity.error} onRetry={() => void activity.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon="pulse-outline" title={t('activity.empty')} />
      ) : (
        <Card padded={false}>
          {items.map((a, i) => (
            <View key={a.id} style={styles.item}>
              {i > 0 ? <Divider /> : null}
              <ActivityItem item={a} />
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ item: {} });
