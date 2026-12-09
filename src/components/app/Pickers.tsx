import { StyleSheet, View } from 'react-native';

import { Avatar, Chip, ChipGroup, Text } from '@/components/ui';
import { type CategoryDef } from '@/constants/categories';
import { useI18n } from '@/providers/I18nProvider';
import type { MemberInfo } from '@/services/family';
import { spacing } from '@/theme/tokens';

export function CategoryPicker({
  label,
  categories,
  value,
  onChange,
}: {
  label: string;
  categories: readonly CategoryDef[];
  value: string;
  onChange: (key: string) => void;
}) {
  const { tDynamic } = useI18n();
  return (
    <View style={styles.block}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <ChipGroup
        scroll
        value={value}
        onChange={onChange}
        options={categories.map((c) => ({ value: c.key, label: tDynamic(`categories.${c.key}`, c.key), icon: c.icon, color: c.color }))}
      />
    </View>
  );
}

/** Single-select member picker (optionally allowing "none"). */
export function MemberPicker({
  label,
  members,
  value,
  onChange,
  allowNone = false,
  currentUserId,
}: {
  label: string;
  members: MemberInfo[];
  value: string | null;
  onChange: (id: string | null) => void;
  allowNone?: boolean;
  currentUserId?: string;
}) {
  const { t } = useI18n();
  return (
    <View style={styles.block}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <View style={styles.wrap}>
        {allowNone ? <Chip label={t('common.unassigned')} selected={value === null} onPress={() => onChange(null)} icon="remove-circle-outline" /> : null}
        {members.map((m) => (
          <Chip
            key={m.id}
            label={m.id === currentUserId ? t('common.you') : m.name}
            selected={value === m.id}
            onPress={() => onChange(m.id)}
            left={<Avatar name={m.name} path={m.avatarPath} size={22} seed={m.id} />}
          />
        ))}
      </View>
    </View>
  );
}

/** Multi-select member picker. */
export function MemberMultiPicker({
  label,
  members,
  value,
  onChange,
  currentUserId,
  error,
}: {
  label: string;
  members: MemberInfo[];
  value: string[];
  onChange: (ids: string[]) => void;
  currentUserId?: string;
  error?: string;
}) {
  const { t } = useI18n();
  const allSelected = members.length > 0 && members.every((m) => value.includes(m.id));
  const toggle = (id: string) => {
    // Preserve member order so equal-split remainders are deterministic.
    const next = value.includes(id) ? value.filter((v) => v !== id) : [...value, id];
    onChange(members.map((m) => m.id).filter((mid) => next.includes(mid)));
  };
  return (
    <View style={styles.block}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <View style={styles.wrap}>
        <Chip
          label={t('common.everyone')}
          icon="people"
          selected={allSelected}
          onPress={() => onChange(allSelected ? [] : members.map((m) => m.id))}
        />
        {members.map((m) => (
          <Chip
            key={m.id}
            label={m.id === currentUserId ? t('common.you') : m.name}
            selected={value.includes(m.id)}
            onPress={() => toggle(m.id)}
            left={<Avatar name={m.name} path={m.avatarPath} size={22} seed={m.id} />}
          />
        ))}
      </View>
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
