import { StyleSheet, View } from 'react-native';

import { ActivityItem } from '@/components/app/ItemCards';
import { Card, Divider, EmptyState, ErrorState, Screen, SkeletonList } from '@/components/ui';
import { useActivity } from '@/hooks/queries';
import { useI18n } from '@/providers/I18nProvider';
import { spacing } from '@/theme/tokens';

export default function ActivityScreen() {
  const { t } = useI18n();
  const activity = useActivity(100);
  const items = activity.data ?? [];
  return (
    <Screen onRefresh={() => activity.refetch()}>
      {activity.isPending ? (
        <SkeletonList rows={6} />
      ) : activity.isError ? (
        <ErrorState error={activity.error} onRetry={() => void activity.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState icon="pulse-outline" title={t('activity.empty')} />
      ) : (
        <Card padded={false}>
          {items.map((a, i) => (
            <View key={a.id}>
              {i > 0 ? <Divider /> : null}
              <View style={styles.item}>
                <ActivityItem item={a} />
              </View>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ item: { paddingHorizontal: spacing.lg } });
