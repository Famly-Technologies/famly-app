import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form';

import { DateField, MoneyField, TextField, TimeField } from '@/components/ui';
import type { TextFieldProps } from '@/components/ui/TextField';

interface BaseProps<T extends FieldValues> {
  control: Control<T>;
  name: FieldPath<T>;
}

export function FormTextField<T extends FieldValues>({
  control,
  name,
  onChangeText,
  ...props
}: BaseProps<T> & Omit<TextFieldProps, 'value'>) {
  const { field, fieldState } = useController({ control, name });
  return (
    <TextField
      value={typeof field.value === 'string' ? field.value : String(field.value ?? '')}
      onChangeText={(v) => {
        field.onChange(v);
        onChangeText?.(v);
      }}
      onBlur={field.onBlur}
      error={fieldState.error?.message}
      {...props}
    />
  );
}

export function FormMoneyField<T extends FieldValues>({
  control,
  name,
  ...props
}: BaseProps<T> & Omit<TextFieldProps, 'value' | 'onChangeText'> & { currency?: string }) {
  const { field, fieldState } = useController({ control, name });
  return (
    <MoneyField
      value={typeof field.value === 'string' ? field.value : ''}
      onChangeText={(v) => field.onChange(v.replace(/[^0-9.,]/g, ''))}
      onBlur={field.onBlur}
      error={fieldState.error?.message}
      {...props}
    />
  );
}

export function FormDateField<T extends FieldValues>({
  control,
  name,
  label,
  minimumDate,
  maximumDate,
}: BaseProps<T> & { label: string; minimumDate?: string; maximumDate?: string }) {
  const { field, fieldState } = useController({ control, name });
  return (
    <DateField
      label={label}
      value={field.value as string}
      onChange={field.onChange}
      error={fieldState.error?.message}
      minimumDate={minimumDate}
      maximumDate={maximumDate}
    />
  );
}

export function FormTimeField<T extends FieldValues>({ control, name, label }: BaseProps<T> & { label: string }) {
  const { field, fieldState } = useController({ control, name });
  return <TimeField label={label} value={field.value as string} onChange={field.onChange} error={fieldState.error?.message} />;
}
