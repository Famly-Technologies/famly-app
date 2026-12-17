import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import type { IconName } from '@/constants/categories';
import { currencySymbol } from '@/lib/money';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { MIN_TOUCH, radius, spacing, typography } from '@/theme/tokens';

import { Text } from './Text';

export interface TextFieldProps extends TextInputProps {
  label?: string;
  error?: string;
  hint?: string;
  icon?: IconName;
  prefix?: string;
  secureToggle?: boolean;
  optional?: boolean;
}

/** Translates validation.* / errors.* message keys produced by schemas and forms. */
export function useFieldError(message: string | undefined): string | undefined {
  const { tDynamic } = useI18n();
  if (!message) return undefined;
  return message.startsWith('validation.') || message.startsWith('errors.') ? tDynamic(message, message) : message;
}

export function TextField({
  label,
  error,
  hint,
  icon,
  prefix,
  secureToggle,
  secureTextEntry,
  optional,
  style,
  multiline,
  editable = true,
  ...rest
}: TextFieldProps) {
  const { colors } = useAppTheme();
  const { t } = useI18n();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(true);
  const errorText = useFieldError(error);

  const borderColor = errorText ? colors.danger : focused ? colors.primary : colors.border;

  return (
    <View style={styles.wrapper}>
      {label ? (
        <View style={styles.labelRow}>
          <Text variant="label" tone="muted">
            {label}
          </Text>
          {optional ? (
            <Text variant="caption" tone="subtle">
              {t('common.optional')}
            </Text>
          ) : null}
        </View>
      ) : null}
      <View
        style={[
          styles.field,
          {
            borderColor,
            backgroundColor: editable ? colors.surface : colors.surfaceAlt,
            minHeight: multiline ? 96 : 52,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}>
        {icon ? <Ionicons name={icon} size={20} color={colors.textSubtle} style={multiline ? styles.iconTop : undefined} /> : null}
        {prefix ? (
          <Text variant="bodyStrong" tone="muted">
            {prefix}
          </Text>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.textSubtle}
          selectionColor={colors.primary}
          secureTextEntry={secureToggle ? hidden : secureTextEntry}
          multiline={multiline}
          editable={editable}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[
            styles.input,
            typography.body,
            Platform.OS === 'web' ? styles.webInput : null,
            { color: colors.text, textAlignVertical: multiline ? 'top' : 'center', paddingTop: multiline ? spacing.md : 0 },
            style,
          ]}
          {...rest}
        />
        {secureToggle ? (
          <Pressable
            onPress={() => setHidden((h) => !h)}
            accessibilityRole="button"
            accessibilityLabel={hidden ? t('auth.showPassword') : t('auth.hidePassword')}
            hitSlop={10}>
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={20} color={colors.textSubtle} />
          </Pressable>
        ) : null}
      </View>
      {errorText ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">
          {errorText}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="subtle">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

export function MoneyField({ currency = 'MYR', ...props }: TextFieldProps & { currency?: string }) {
  return <TextField prefix={currencySymbol(currency)} keyboardType="decimal-pad" inputMode="decimal" placeholder="0.00" {...props} />;
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs + 2 },
  // iOS Safari zooms the whole page into any focused input under 16px and stays zoomed.
  // 16px stops that without disabling pinch-zoom for people who need it.
  webInput: { fontSize: 16, lineHeight: 22 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  field: {
    flexDirection: 'row',
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  iconTop: { marginTop: spacing.md },
  input: { flex: 1, minHeight: MIN_TOUCH, paddingVertical: spacing.sm },
});
