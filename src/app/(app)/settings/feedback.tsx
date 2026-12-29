import Ionicons from '@expo/vector-icons/Ionicons';
import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { useController, useForm, useWatch } from 'react-hook-form';
import { Pressable, StyleSheet, View } from 'react-native';

import { FormTextField } from '@/components/form/FormFields';
import { Button, ChipGroup, EmptyState, Screen, Text } from '@/components/ui';
import { useAction } from '@/hooks/useAction';
import { feedbackSchema, type FeedbackValues } from '@/lib/validation';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { submitFeedback } from '@/services/feedback';
import { spacing } from '@/theme/tokens';

export default function FeedbackScreen() {
  const { t } = useI18n();
  const { familyId } = useCurrentFamily();
  const { busy, run } = useAction();
  const [sent, setSent] = useState(false);
  const { control, handleSubmit, setValue } = useForm<FeedbackValues>({
    resolver: zodResolver(feedbackSchema),
    defaultValues: { category: 'idea', rating: null, message: '' },
  });
  const category = useWatch({ control, name: 'category' });

  const submit = handleSubmit((v) =>
    run(async () => {
      await submitFeedback({ familyId, category: v.category, message: v.message, rating: v.rating });
      setSent(true);
    }),
  );

  if (sent) {
    return (
      <Screen>
        <EmptyState
          icon="heart-outline"
          title={t('feedback.thanksTitle')}
          message={t('feedback.thanksBody')}
          actionLabel={t('common.done')}
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  return (
    <Screen keyboard>
      <View style={styles.form}>
        <Text tone="muted">{t('feedback.intro')}</Text>

        <View style={styles.block}>
          <Text variant="label" tone="muted">
            {t('feedback.type')}
          </Text>
          <ChipGroup
            value={category}
            onChange={(v) => setValue('category', v)}
            options={[
              { value: 'idea', label: t('feedback.idea'), icon: 'bulb-outline' },
              { value: 'bug', label: t('feedback.bug'), icon: 'bug-outline' },
              { value: 'other', label: t('feedback.other'), icon: 'chatbubble-ellipses-outline' },
            ]}
          />
        </View>

        <RatingField control={control} />

        <FormTextField
          control={control}
          name="message"
          label={t('feedback.message')}
          placeholder={category === 'bug' ? t('feedback.bugPlaceholder') : t('feedback.placeholder')}
          multiline
          maxLength={2000}
        />
        <Text variant="caption" tone="subtle">
          {t('feedback.privacyHint')}
        </Text>

        <Button title={t('feedback.send')} onPress={() => void submit()} loading={busy} fullWidth size="lg" />
      </View>
    </Screen>
  );
}

/** Optional 1–5 stars; tapping the selected star again clears it. */
function RatingField({ control }: { control: ReturnType<typeof useForm<FeedbackValues>>['control'] }) {
  const { t } = useI18n();
  const { colors } = useAppTheme();
  const { field } = useController({ control, name: 'rating' });
  const value = field.value;
  return (
    <View style={styles.block}>
      <View style={styles.labelRow}>
        <Text variant="label" tone="muted">
          {t('feedback.rating')}
        </Text>
        <Text variant="caption" tone="subtle">
          {t('common.optional')}
        </Text>
      </View>
      <View style={styles.stars} accessibilityRole="radiogroup" accessibilityLabel={t('feedback.rating')}>
        {[1, 2, 3, 4, 5].map((n) => {
          const on = value !== null && n <= value;
          return (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityState={{ checked: value === n }}
              accessibilityLabel={t('feedback.stars', { count: n })}
              hitSlop={6}
              onPress={() => field.onChange(value === n ? null : n)}
              style={styles.star}>
              <Ionicons name={on ? 'star' : 'star-outline'} size={32} color={on ? colors.warning : colors.textSubtle} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
  block: { gap: spacing.sm },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stars: { flexDirection: 'row', gap: spacing.sm },
  star: { padding: 2 },
});
