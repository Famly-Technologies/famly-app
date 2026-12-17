import Ionicons from '@expo/vector-icons/Ionicons';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useRef, useState, type CSSProperties } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { makeDate, parseDate, type DateString } from '@/lib/dates';
import { useI18n } from '@/providers/I18nProvider';
import { useAppTheme } from '@/providers/ThemeProvider';
import { radius, spacing } from '@/theme/tokens';

import { Button } from './Button';
import { Text } from './Text';
import { useFieldError } from './TextField';

/**
 * Date/time pickers. Values are KL wall-clock strings ("YYYY-MM-DD", "HH:mm").
 * The native picker works in device-local time, so we build a local Date with
 * the same wall-clock components and read them back — no timezone math here.
 */

function toLocalDate(date: DateString, time = '12:00'): Date {
  const { year, month, day } = parseDate(date);
  const [h, m] = time.split(':').map(Number);
  return new Date(year, month - 1, day, h, m);
}

interface PickerFieldProps {
  label: string;
  mode: 'date' | 'time';
  value: string;
  onChange: (v: string) => void;
  error?: string;
  minimumDate?: DateString;
  maximumDate?: DateString;
  display: string;
  icon: 'calendar-outline' | 'time-outline';
}

function PickerField({ label, mode, value, onChange, error, minimumDate, maximumDate, display, icon }: PickerFieldProps) {
  const { colors, scheme } = useAppTheme();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const errorText = useFieldError(error);
  const current = mode === 'date' ? toLocalDate(value) : toLocalDate('2026-01-01', value);
  const [draft, setDraft] = useState<Date>(current);

  const emit = (d: Date) => {
    if (mode === 'date') onChange(makeDate(d.getFullYear(), d.getMonth() + 1, d.getDate()));
    else onChange(`${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`);
  };

  const onAndroidChange = (event: DateTimePickerEvent, d?: Date) => {
    setOpen(false);
    if (event.type === 'set' && d) emit(d);
  };

  const pickerProps = {
    mode,
    minimumDate: minimumDate ? toLocalDate(minimumDate, '00:00') : undefined,
    maximumDate: maximumDate ? toLocalDate(maximumDate, '23:59') : undefined,
    is24Hour: false,
  };

  const fieldColors = { borderColor: errorText ? colors.danger : colors.border, backgroundColor: colors.surface };
  const fieldContent = (
    <>
      <Ionicons name={icon} size={20} color={colors.textSubtle} />
      <Text style={styles.value}>{display}</Text>
      <Ionicons name="chevron-down" size={18} color={colors.textSubtle} />
    </>
  );

  return (
    <View style={styles.wrapper}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      {Platform.OS === 'web' ? (
        <View style={[styles.field, fieldColors]}>
          {fieldContent}
          <WebPickerInput mode={mode} value={value} onChange={onChange} minimumDate={minimumDate} maximumDate={maximumDate} label={`${label}: ${display}`} />
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${display}`}
          onPress={() => {
            setDraft(current);
            setOpen(true);
          }}
          style={[styles.field, fieldColors]}>
          {fieldContent}
        </Pressable>
      )}
      {errorText ? (
        <Text variant="caption" tone="danger">
          {errorText}
        </Text>
      ) : null}

      {open && Platform.OS === 'android' ? <DateTimePicker value={current} onChange={onAndroidChange} {...pickerProps} /> : null}

      {Platform.OS === 'ios' ? (
        <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
          <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={() => setOpen(false)} accessibilityLabel={t('common.close')}>
            <Pressable style={[styles.sheet, { backgroundColor: colors.elevated }]} onPress={() => undefined}>
              <DateTimePicker
                value={draft}
                display={mode === 'date' ? 'inline' : 'spinner'}
                themeVariant={scheme}
                accentColor={colors.primary}
                onChange={(_e, d) => d && setDraft(d)}
                {...pickerProps}
              />
              <View style={styles.actions}>
                <Button title={t('common.cancel')} variant="ghost" onPress={() => setOpen(false)} style={styles.flex} />
                <Button
                  title={t('common.done')}
                  onPress={() => {
                    emit(draft);
                    setOpen(false);
                  }}
                  style={styles.flex}
                />
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}

/**
 * Web: the community picker renders nothing in the browser, so lay the
 * browser's own date/time input invisibly over the field. Tapping the field
 * opens the native browser picker (iOS Safari wheel, Chrome calendar).
 */
function WebPickerInput({
  mode,
  value,
  onChange,
  minimumDate,
  maximumDate,
  label,
}: {
  mode: 'date' | 'time';
  value: string;
  onChange: (v: string) => void;
  minimumDate?: DateString;
  maximumDate?: DateString;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <input
      ref={ref}
      type={mode}
      aria-label={label}
      value={value}
      min={mode === 'date' ? minimumDate : undefined}
      max={mode === 'date' ? maximumDate : undefined}
      onClick={() => {
        try {
          ref.current?.showPicker();
        } catch {
          // Older browsers open the picker on focus instead.
        }
      }}
      onChange={(e) => {
        if (e.target.value) onChange(e.target.value);
      }}
      style={webInputStyle}
    />
  );
}

const webInputStyle: CSSProperties = {
  position: 'absolute',
  inset: 0,
  width: '100%',
  height: '100%',
  boxSizing: 'border-box',
  opacity: 0,
  // Below 16px iOS Safari zooms the page when the input is focused.
  fontSize: 16,
  cursor: 'pointer',
  border: 0,
  padding: 0,
  margin: 0,
};

export function DateField(props: {
  label: string;
  value: DateString;
  onChange: (v: DateString) => void;
  error?: string;
  minimumDate?: DateString;
  maximumDate?: DateString;
}) {
  const { formatDate } = useI18n();
  return <PickerField {...props} mode="date" icon="calendar-outline" display={formatDate(props.value, 'weekday') + ' ' + props.value.slice(0, 4)} />;
}

export function TimeField(props: { label: string; value: string; onChange: (v: string) => void; error?: string }) {
  const { t } = useI18n();
  const [h, m] = props.value.split(':').map(Number);
  const display = `${h % 12 === 0 ? 12 : h % 12}:${(m ?? 0).toString().padStart(2, '0')} ${h < 12 ? t('dates.am') : t('dates.pm')}`;
  return <PickerField {...props} mode="time" icon="time-outline" display={display} />;
}

const styles = StyleSheet.create({
  // No `flex: 1` here: on web it sets flex-basis 0, and in a vertical form Safari then
  // collapses the field so the next label draws over it. Rows that need equal widths
  // wrap each field in their own `flex: 1` view (see EventForm).
  wrapper: { gap: spacing.xs + 2 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 52,
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
  },
  value: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, padding: spacing.lg, paddingBottom: spacing.xxxl },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md },
  flex: { flex: 1 },
});
