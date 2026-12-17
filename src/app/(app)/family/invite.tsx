import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { Platform, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, ErrorState, IconButton, Screen, SectionHeader, SkeletonList, Text, useToast } from '@/components/ui';
import { useInvalidate, useInvitations } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { env } from '@/lib/env';
import { shareText } from '@/lib/share';
import { klDateOf } from '@/lib/dates';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import { createInvitation, formatInviteCode, revokeInvitation } from '@/services/family';
import { spacing } from '@/theme/tokens';

/** Link that opens the app's invite route (universal link when configured, app scheme otherwise). */
function inviteLink(code: string): string {
  if (env.inviteBaseUrl) return `${env.inviteBaseUrl.replace(/\/$/, '')}/invite/${code}`;
  return Linking.createURL(`invite/${code}`);
}

export default function InviteScreen() {
  const { t, formatDate } = useI18n();
  const { familyId, isAdmin, family } = useCurrentFamily();
  const invites = useInvitations(isAdmin);
  const invalidate = useInvalidate();
  const { show, showError } = useToast();
  const { busy, run } = useAction();

  if (!isAdmin) {
    return (
      <Screen>
        <EmptyState icon="lock-closed-outline" title={t('family.adminOnlyInvite')} />
      </Screen>
    );
  }

  const share = async (code: string) => {
    const message = t('family.shareMessage', { code: formatInviteCode(code), link: inviteLink(code) });
    const outcome = await shareText(message, family.name);
    if (outcome === 'copied') show(t('family.inviteMessageCopied'));
    if (outcome === 'failed') showError(new Error('share failed'));
  };

  const create = () =>
    run(async () => {
      const inv = await createInvitation(familyId);
      await invalidate('invitations', 'activity');
      // Browsers only open the share sheet straight from a tap, and this runs
      // after a network call: on the web the new code simply appears in the
      // list below with its own Share button.
      if (Platform.OS !== 'web') await share(inv.code);
    });

  const revoke = async (id: string) => {
    const ok = await confirmAction({
      title: t('family.revoke'),
      message: t('family.revokeConfirm'),
      confirmLabel: t('family.revoke'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await run(async () => {
      await revokeInvitation(id);
      await invalidate('invitations');
    });
  };

  const list = invites.data ?? [];

  return (
    <Screen refreshing={invites.isRefetching} onRefresh={() => void invites.refetch()}>
      <Card tone="soft">
        <Text variant="heading">{t('family.inviteTitle')}</Text>
        <Text tone="muted" style={styles.mt}>
          {t('family.inviteBody')}
        </Text>
        <Button title={t('family.generateCode')} icon="add-circle-outline" onPress={() => void create()} loading={busy} fullWidth style={styles.mt} />
        <Text variant="caption" tone="subtle" align="center" style={styles.mt}>
          {t('family.validFor', { count: 5 })}
        </Text>
      </Card>

      <SectionHeader title={t('family.activeInvites')} />
      {invites.isPending ? (
        <SkeletonList rows={2} />
      ) : invites.isError ? (
        <ErrorState error={invites.error} onRetry={() => void invites.refetch()} />
      ) : list.length === 0 ? (
        <Text tone="muted">{t('family.noInvites')}</Text>
      ) : (
        <View style={styles.list}>
          {list.map((inv) => (
            <Card key={inv.id}>
              <Text variant="title" selectable style={styles.code}>
                {formatInviteCode(inv.code)}
              </Text>
              <Text variant="caption" tone="muted">
                {t('family.usesLeft', { count: inv.max_uses - inv.use_count, date: formatDate(klDateOf(inv.expires_at), 'short') })}
              </Text>
              <View style={styles.actions}>
                <Button title={t('common.share')} icon="share-outline" size="sm" onPress={() => void share(inv.code)} />
                <Button
                  title={t('common.copy')}
                  icon="copy-outline"
                  size="sm"
                  variant="secondary"
                  onPress={() =>
                    void Clipboard.setStringAsync(formatInviteCode(inv.code))
                      .then(() => show(t('common.copied')))
                      .catch(() => undefined)
                  }
                />
                <View style={styles.flex} />
                <IconButton icon="close-circle-outline" tone="danger" accessibilityLabel={t('family.revoke')} onPress={() => void revoke(inv.id)} />
              </View>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mt: { marginTop: spacing.md },
  list: { gap: spacing.md },
  code: { letterSpacing: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
});
