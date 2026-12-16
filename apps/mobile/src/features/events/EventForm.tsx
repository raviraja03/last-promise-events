import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { colors, radii, spacing } from '@lp/brand';
import { budgetRangeLabels, budgetRanges, type EventInput, type EventView } from '@lp/contracts';
import { AppText, Button, ChipGroup, Notice, TextField } from '@lp/ui-native';

import { applyApiError } from '@/shared/forms';

const EVENT_TYPES = ['Wedding', 'Engagement', 'Reception', 'Birthday', 'Anniversary', 'Corporate', 'Other'] as const;

const today = () => new Date().toISOString().slice(0, 10);

/** Form values are strings; they are converted to the API's `EventInput` on submit. */
const schema = z.object({
  title: z.string().trim().min(2, 'Give your event a name.').max(160),
  eventType: z.string().trim().min(2, 'Choose or enter the type of event.').max(120),
  eventDate: z.union([z.literal(''), z.iso.date('Use the format YYYY-MM-DD, for example 2027-02-14.').refine((d) => d >= today(), 'Choose today or a future date.')]),
  dateFlexible: z.boolean(),
  city: z.string().trim().min(2, 'Enter the city.').max(120),
  location: z.string().trim().max(180),
  expectedGuests: z.union([z.literal(''), z.string().regex(/^\d{1,6}$/, 'Enter a number.').refine((n) => Number(n) >= 1, 'Enter at least 1.')]),
  budgetRange: z.enum(budgetRanges).optional(),
  notes: z.string().trim().max(5000),
});
type Form = z.input<typeof schema>;

export function toEventInput(v: z.output<typeof schema>): EventInput {
  return {
    title: v.title, eventType: v.eventType, city: v.city, dateFlexible: v.dateFlexible,
    eventDate: v.eventDate || undefined, location: v.location || undefined, notes: v.notes || undefined,
    expectedGuests: v.expectedGuests ? Number(v.expectedGuests) : undefined, budgetRange: v.budgetRange,
  };
}

export function EventForm({ initial, submitLabel, onSubmit }: { initial?: EventView; submitLabel: string; onSubmit: (input: EventInput) => Promise<unknown> }) {
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: initial?.title ?? '', eventType: initial?.eventType ?? '', eventDate: initial?.eventDate ?? '', dateFlexible: initial?.dateFlexible ?? false,
      city: initial?.city ?? '', location: initial?.location ?? '', expectedGuests: initial?.expectedGuests ? String(initial.expectedGuests) : '',
      budgetRange: initial?.budgetRange ?? undefined, notes: initial?.notes ?? '',
    },
  });

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try { await onSubmit(toEventInput(values)); } catch (error) {
      setFormError(applyApiError(error, setError, ['title', 'eventType', 'eventDate', 'city', 'location', 'expectedGuests', 'budgetRange', 'notes']));
    }
  });

  return (
    <View style={styles.form}>
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="title" render={({ field }) => <TextField error={errors.title?.message} label="Event name" onBlur={field.onBlur} onChangeText={field.onChange} placeholder="Our wedding" value={field.value} />} />
      <Controller control={control} name="eventType" render={({ field }) => (
        <View style={styles.gap}>
          <ChipGroup label="Type of event" onChange={(v) => field.onChange(v ?? '')} options={EVENT_TYPES.map((t) => ({ value: t, label: t }))} value={(EVENT_TYPES as readonly string[]).includes(field.value) ? field.value : field.value ? 'Other' : undefined} />
          {field.value && !(EVENT_TYPES as readonly string[]).includes(field.value) || field.value === 'Other'
            ? <TextField error={errors.eventType?.message} label="Describe the event" onChangeText={field.onChange} value={field.value === 'Other' ? '' : field.value} />
            : errors.eventType ? <AppText accessibilityRole="alert" style={styles.error} variant="bodySmall">{errors.eventType.message}</AppText> : null}
        </View>
      )} />
      <Controller control={control} name="eventDate" render={({ field }) => <TextField error={errors.eventDate?.message} hint="Optional. YYYY-MM-DD" inputMode="numeric" label="Date" maxLength={10} onBlur={field.onBlur} onChangeText={field.onChange} placeholder="2027-02-14" value={field.value} />} />
      <Controller control={control} name="dateFlexible" render={({ field }) => (
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: field.value }} onPress={() => field.onChange(!field.value)} style={styles.toggle}>
          <View style={[styles.box, field.value && styles.boxOn]}>{field.value ? <AppText tone="onAccent" variant="label">✓</AppText> : null}</View>
          <AppText variant="bodySmall">The date is flexible</AppText>
        </Pressable>
      )} />
      <Controller control={control} name="city" render={({ field }) => <TextField error={errors.city?.message} label="City" onBlur={field.onBlur} onChangeText={field.onChange} placeholder="Jaipur" value={field.value} />} />
      <Controller control={control} name="location" render={({ field }) => <TextField error={errors.location?.message} hint="Optional. Venue or area, if known." label="Venue / location" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} />
      <Controller control={control} name="expectedGuests" render={({ field }) => <TextField error={errors.expectedGuests?.message} hint="Optional." inputMode="numeric" label="Expected guests" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} />
      <Controller control={control} name="budgetRange" render={({ field }) => <ChipGroup allowClear label="Budget (optional)" onChange={field.onChange} options={budgetRanges.map((b) => ({ value: b, label: budgetRangeLabels[b] }))} value={field.value} />} />
      <Controller control={control} name="notes" render={({ field }) => <TextField error={errors.notes?.message} hint="Optional. Anything vendors should know." label="Notes" multiline onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} />
      <Button disabled={isSubmitting} label={isSubmitting ? 'Saving…' : submitLabel} onPress={() => void submit()} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  gap: { gap: spacing.sm },
  toggle: { alignItems: 'center', flexDirection: 'row', gap: spacing.md, minHeight: 44 },
  box: { alignItems: 'center', borderColor: colors.accent, borderRadius: radii.sm, borderWidth: 1, height: 26, justifyContent: 'center', width: 26 },
  boxOn: { backgroundColor: colors.accent },
  error: { color: '#F2A7A7' },
});
