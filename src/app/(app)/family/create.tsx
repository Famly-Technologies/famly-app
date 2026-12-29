import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { CreateFamilyForm } from '@/components/family/CreateFamilyForm';
import { AnotherFamilyNote } from '@/components/family/AnotherFamilyNote';
import { Screen, Text, useToast } from '@/components/ui';
import { MAX_FAMILIES } from '@/features/family/activeFamily';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { spacing } from '@/theme/tokens';

/** Create another family while already in one. */
export default function CreateAnotherFamily() {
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
        <Text tone="muted">{t('setup.createFamilyDesc')}</Text>
        {families.length >= MAX_FAMILIES ? (
          <Text>{t('family.limitReached', { max: MAX_FAMILIES })}</Text>
        ) : (
          <>
            <AnotherFamilyNote />
            <CreateFamilyForm onDone={onDone} />
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ body: { gap: spacing.lg } });
