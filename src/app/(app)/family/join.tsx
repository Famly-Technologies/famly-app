import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { JoinFamilyForm } from '@/components/family/JoinFamilyForm';
import { AnotherFamilyNote } from '@/components/family/AnotherFamilyNote';
import { Screen, Text, useToast } from '@/components/ui';
import { MAX_FAMILIES } from '@/features/family/activeFamily';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { spacing } from '@/theme/tokens';

/** Join another family while already in one. */
export default function JoinAnotherFamily() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { t } = useI18n();
  const { show } = useToast();
  const { families } = useCurrentFamily();
  const onDone = (name: string) => {
    router.replace('/home');
    show(t('family.switched', { name }));
  };
  return (
    <Screen keyboard>
      <View style={styles.body}>
        <Text tone="muted">{t('setup.joinFamilyDesc')}</Text>
        {families.length >= MAX_FAMILIES ? (
          <Text>{t('family.limitReached', { max: MAX_FAMILIES })}</Text>
        ) : (
          <>
            <AnotherFamilyNote />
            <JoinFamilyForm initialCode={code} onDone={onDone} />
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ body: { gap: spacing.lg } });
