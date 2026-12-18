import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View, type TextInputProps, type TextStyle } from 'react-native';

import type { IconName } from '@/constants/categories';
import { currencySymbol, formatCentsInput } from '@/lib/money';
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
            { color: colors.text, textAlignVertical: multiline ? 'top' : 'center', paddingTop: multiline ? spacing.md : spacing.sm },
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

/**
 * Amount entry like a cash machine: the user types digits only and the last two
 * are always the sen, so 1 → 0.01, 1250 → 12.50. No decimal point to type.
 */
export function MoneyField({ currency = 'MYR', onChangeText, ...props }: TextFieldProps & { currency?: string }) {
  return (
    <TextField
      prefix={currencySymbol(currency)}
      keyboardType="number-pad"
      inputMode="numeric"
      placeholder="0.00"
      {...props}
      onChangeText={(text) => onChangeText?.(formatCentsInput(text))}
    />
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs + 2 },
  // iOS Safari zooms the whole page into any focused input under 16px and stays zoomed.
  // 16px stops that without disabling pinch-zoom for people who need it.
  // The field's own border turns primary on focus, so the browser's focus ring
  // inside it would draw a second box; keyboard focus stays visible via the border.
  // Chrome draws an `outline-style: auto` ring even at width 0, so the style must
  // be "none". react-native-web passes it through; RN's types only list solid/
  // dotted/dashed, hence the cast (web-only style, never reaches native).
  webInput: { fontSize: 16, lineHeight: 22, outlineStyle: 'none' as TextStyle['outlineStyle'] },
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
