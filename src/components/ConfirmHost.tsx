import { useEffect, useSyncExternalStore } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { confirmStore } from '@/lib/confirmStore';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

/** Renders `confirmAction` dialogs on web. Mounted once in the root layout. */
export function ConfirmHost() {
  const { colors } = useAppTheme();
  const req = useSyncExternalStore(confirmStore.subscribe, confirmStore.get, confirmStore.get);

  useEffect(() => confirmStore.mountHost(), []);

  return (
    <Modal visible={!!req} transparent animationType="fade" onRequestClose={() => req?.resolve(false)}>
      <View style={styles.center}>
        <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={() => req?.resolve(false)} accessibilityLabel={req?.cancelLabel} />
        {req ? (
          <View style={[styles.dialog, { backgroundColor: colors.elevated }]} accessibilityRole="alert">
            <Text variant="heading">{req.title}</Text>
            {req.message ? (
              <Text tone="muted" style={styles.message}>
                {req.message}
              </Text>
            ) : null}
            <View style={styles.actions}>
              <Button title={req.cancelLabel} variant="ghost" style={styles.flex} onPress={() => req.resolve(false)} />
              <Button title={req.confirmLabel} variant={req.destructive ? 'danger' : 'primary'} style={styles.flex} onPress={() => req.resolve(true)} />
            </View>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  dialog: { width: '100%', maxWidth: 400, borderRadius: radius.xl, padding: spacing.lg },
  message: { marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  flex: { flex: 1 },
});
