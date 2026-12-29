import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Tip } from '@/components/app/Tip';
import { PlusHint } from '@/components/app/Plus';
import { Avatar, Badge, Button, Card, Divider, ListRow, Screen, SectionHeader, SegmentedControl, Sheet, Text, TextField, useToast } from '@/components/ui';
import { canLeaveFamily, canRemoveMember } from '@/features/family/permissions';
import { canAddMore } from '@/features/subscription/entitlements';
import { useInvalidate, usePendingTransfer } from '@/hooks/queries';
import { useAction } from '@/hooks/useAction';
import { confirmAction } from '@/lib/confirm';
import { qk } from '@/lib/query';
import { useCurrentFamily } from '@/providers/FamilyProvider';
import { useI18n } from '@/providers/I18nProvider';
import {
  cancelTransfer,
  deleteFamily,
  leaveFamily,
  removeMember,
  requestTransfer,
  respondTransfer,
  setMemberRole,
  updateFamily,
  type MemberInfo,
  type MyFamily,
} from '@/services/family';
import { listFolder, removeImages } from '@/services/storage';
import { spacing } from '@/theme/tokens';
import type { FinanceVisibility } from '@/types/database';

export default function FamilyScreen() {
  const { t, formatDate } = useI18n();
  const { familyId, family, families, switchFamily, members, role, isAdmin, userId, entitlements, memberName, refresh } = useCurrentFamily();
  const transfer = usePendingTransfer();
  const invalidate = useInvalidate();
  const client = useQueryClient();
  const { show } = useToast();
  const { busy, run } = useAction();
  const [selected, setSelected] = useState<MemberInfo | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmName, setConfirmName] = useState('');

  const pending = transfer.data ?? null;
  const atLimit = !canAddMore(entitlements, 'members', members.length);
  const leave = canLeaveFamily(role, members.length);
  const isOwner = role === 'OWNER';

  const afterMembershipChange = async () => {
    await refresh();
    await Promise.all([invalidate('members', 'transfers', 'activity'), client.invalidateQueries({ queryKey: qk.membership(userId) })]);
  };

  /** After leaving or deleting: open another of the user's families, else go back to family setup. */
  const exitFamily = async () => {
    const rest = families.filter((f) => f.id !== familyId);
    const next = rest[0];
    const opened = next ? await switchFamily(next.id).then(() => true, () => false) : false;
    // Say at once that this family is gone. Clearing the cache would not: mounted
    // screens keep showing the last result they received.
    client.setQueryData<MyFamily[]>(qk.membership(userId), rest);
    client.removeQueries({ queryKey: [familyId] });
    client.removeQueries({ queryKey: qk.family(familyId) });
    void client.invalidateQueries({ queryKey: qk.membership(userId) });
    router.replace(next ? '/home' : '/');
    if (next && opened) show(t('family.switched', { name: next.name }));
  };

  const onLeave = async () => {
    const last = members.length === 1;
    const ok = await confirmAction({
      title: t('family.leave'),
      message: last ? t('family.leaveLastConfirm') : t('family.leaveConfirm', { name: family?.name ?? '' }),
      confirmLabel: t('family.leave'),
      cancelLabel: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    const done = await run(async () => {
      await leaveFamily(familyId);
      return true;
    });
    if (done) await exitFamily();
  };

  const onDeleteFamily = async () => {
    const done = await run(async () => {
      // Remove family photos first; storage objects are not cascaded by the database.
      const files = await listFolder('family-images', familyId).catch(() => []);
      if (files.length) await removeImages('family-images', files).catch(() => undefined);
      await deleteFamily(familyId);
      return true;
    });
    if (done) {
      setDeleting(false);
      await exitFamily();
    }
  };

  const memberAction = async (action: 'admin' | 'member' | 'remove' | 'transfer', m: MemberInfo) => {
    if (action === 'remove') {
      const ok = await confirmAction({
        title: t('family.remove'),
        message: t('family.removeConfirm', { name: m.name }),
        confirmLabel: t('common.remove'),
        cancelLabel: t('common.cancel'),
        destructive: true,
      });
      if (!ok) return;
    }
    if (action === 'transfer') {
      const ok = await confirmAction({ title: t('family.transferOwnership'), message: t('family.transferBody'), confirmLabel: t('common.confirm'), cancelLabel: t('common.cancel') });
      if (!ok) return;
    }
    await run(async () => {
      if (action === 'admin') await setMemberRole(familyId, m.id, 'ADMIN');
      if (action === 'member') await setMemberRole(familyId, m.id, 'MEMBER');
      if (action === 'remove') await removeMember(familyId, m.id);
      if (action === 'transfer') {
        await requestTransfer(familyId, m.id);
        show(t('family.transferRequested', { name: m.name }));
      }
      setSelected(null);
      await afterMembershipChange();
    });
  };

  const setVisibility = (v: FinanceVisibility) =>
    run(async () => {
      await updateFamily(familyId, { finance_visibility: v });
      await refresh();
      await invalidate('wallet', 'budgets');
    });

  const selectedActions = selected
    ? {
        role: isOwner && selected.id !== userId && selected.role !== 'OWNER',
        remove: canRemoveMember(role, selected.role, selected.id === userId),
        transfer: isOwner && selected.id !== userId && !pending,
      }
    : null;

  return (
    <View style={styles.flex}>
      <Screen refreshing={transfer.isRefetching} onRefresh={() => void afterMembershipChange()}>
        {isAdmin ? <Tip id="family.invite" /> : null}
        <Card>
          <View style={styles.head}>
            <Avatar name={family?.name} path={family?.avatar_path} bucket="family-images" size={64} seed={familyId} />
            <View style={styles.flex}>
              <Text variant="title" numberOfLines={2}>
                {family?.name}
              </Text>
              <Text tone="muted">{t('family.memberCount', { count: members.length, max: entitlements.max_members })}</Text>
              {entitlements.plan === 'PLUS' ? <Badge label="Plus" tone="plus" icon="sparkles" /> : null}
            </View>
          </View>
          {isAdmin ? <Button title={t('family.editFamily')} icon="create-outline" variant="outline" size="sm" onPress={() => router.push('/family/edit')} style={styles.mt} /> : null}
        </Card>

        {pending ? (
          <Card tone="soft" style={styles.mt}>
            {pending.to_user === userId ? (
              <>
                <Text variant="bodyStrong">{t('family.incomingTransfer', { name: memberName(pending.from_user) })}</Text>
                <View style={styles.actions}>
                  <Button
                    title={t('family.accept')}
                    size="sm"
                    loading={busy}
                    onPress={() => void run(async () => { await respondTransfer(pending.id, true); await afterMembershipChange(); })}
                  />
                  <Button
                    title={t('family.decline')}
                    size="sm"
                    variant="ghost"
                    onPress={() => void run(async () => { await respondTransfer(pending.id, false); await afterMembershipChange(); })}
                  />
                </View>
              </>
            ) : (
              <>
                <Text>{t('family.pendingTransfer', { name: memberName(pending.to_user) })}</Text>
                {pending.from_user === userId ? (
                  <Button
                    title={t('family.cancelTransfer')}
                    size="sm"
                    variant="ghost"
                    style={styles.mt}
                    onPress={() => void run(async () => { await cancelTransfer(pending.id); await afterMembershipChange(); })}
                  />
                ) : null}
              </>
            )}
          </Card>
        ) : null}

        <SectionHeader title={t('family.members')} actionLabel={isAdmin ? t('family.invite') : undefined} onAction={isAdmin ? () => router.push('/family/invite') : undefined} />
        <Card padded={false}>
          {members.map((m, i) => {
            const manageable = isAdmin && m.id !== userId && (isOwner || canRemoveMember(role, m.role, false));
            return (
              <View key={m.id}>
                {i > 0 ? <Divider /> : null}
                <ListRow
                  left={<Avatar name={m.name} path={m.avatarPath} size={40} seed={m.id} />}
                  title={m.id === userId ? `${m.name} (${t('common.you')})` : m.name}
                  subtitle={t('family.joined', { date: formatDate(m.joinedAt.slice(0, 10), 'short') })}
                  right={<Badge label={t(`family.${m.role}`)} tone={m.role === 'OWNER' ? 'primary' : m.role === 'ADMIN' ? 'info' : 'neutral'} />}
                  onPress={manageable ? () => setSelected(m) : undefined}
                  accessibilityHint={manageable ? t('family.memberActions') : undefined}
                />
              </View>
            );
          })}
        </Card>
        {isAdmin ? (
          <Button title={t('family.invite')} icon="person-add-outline" onPress={() => router.push('/family/invite')} fullWidth style={styles.mt} />
        ) : (
          <Text variant="caption" tone="muted" style={styles.mt}>
            {t('family.adminOnlyInvite')}
          </Text>
        )}
        <View style={styles.mt}>
          <PlusHint
            text={atLimit ? t('family.upgradeForMembers') : t('subscription.hintMembers', { count: members.length, max: entitlements.max_members })}
          />
        </View>

        {isAdmin ? (
          <>
            <SectionHeader title={t('family.financeVisibility')} />
            <SegmentedControl
              value={family?.finance_visibility ?? 'ALL_MEMBERS'}
              onChange={(v) => void setVisibility(v)}
              options={[
                { value: 'ALL_MEMBERS', label: t('wallet.visibilityAll') },
                { value: 'ADMINS_ONLY', label: t('wallet.visibilityAdmins') },
              ]}
            />
          </>
        ) : null}

        <SectionHeader title={t('settings.account')} />
        <Card padded={false}>
          <ListRow icon="pulse-outline" title={t('settings.activity')} chevron onPress={() => router.push('/activity')} />
          <Divider />
          <ListRow
            icon="exit-outline"
            title={t('family.leave')}
            subtitle={leave.reason ? t(`errors.${leave.reason}`) : undefined}
            destructive
            onPress={leave.allowed ? () => void onLeave() : undefined}
          />
          {isOwner ? (
            <>
              <Divider />
              <ListRow icon="trash-outline" title={t('family.deleteFamily')} destructive onPress={() => setDeleting(true)} />
            </>
          ) : null}
        </Card>
      </Screen>

      <Sheet visible={selected !== null} onClose={() => setSelected(null)} title={selected?.name ?? ''}>
        {selected && selectedActions ? (
          <View style={styles.sheet}>
            {selectedActions.role ? (
              selected.role === 'MEMBER' ? (
                <Button title={t('family.makeAdmin')} icon="shield-checkmark-outline" variant="secondary" loading={busy} onPress={() => void memberAction('admin', selected)} fullWidth />
              ) : (
                <Button title={t('family.makeMember')} icon="person-outline" variant="secondary" loading={busy} onPress={() => void memberAction('member', selected)} fullWidth />
              )
            ) : null}
            {selectedActions.transfer ? (
              <Button title={t('family.transferOwnership')} icon="key-outline" variant="outline" loading={busy} onPress={() => void memberAction('transfer', selected)} fullWidth />
            ) : null}
            {selectedActions.remove ? (
              <Button title={t('family.remove')} icon="person-remove-outline" variant="danger" loading={busy} onPress={() => void memberAction('remove', selected)} fullWidth />
            ) : null}
          </View>
        ) : null}
      </Sheet>

      <Sheet
        visible={deleting}
        onClose={() => {
          setDeleting(false);
          setConfirmName('');
        }}
        title={t('family.deleteFamily')}>
        <View style={styles.sheet}>
          <Text tone="muted">{t('family.deleteFamilyConfirm')}</Text>
          <TextField label={t('family.typeToConfirm', { name: family?.name ?? '' })} value={confirmName} onChangeText={setConfirmName} autoCapitalize="none" autoCorrect={false} />
          <Button
            title={t('family.deleteFamily')}
            variant="danger"
            disabled={confirmName.trim() !== (family?.name ?? '').trim()}
            loading={busy}
            onPress={() => void onDeleteFamily()}
            fullWidth
          />
        </View>
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  mt: { marginTop: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  sheet: { gap: spacing.md },
});
