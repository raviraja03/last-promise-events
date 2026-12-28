import { useState } from 'react';
import type React from 'react';
import { View } from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { budgetRangeLabels, budgetRanges, type EventInput, type EventView } from '@lp/contracts';
import { AppText, Button, Checkbox, ChipGroup, createStyles, DateField, Divider, FormError, Notice, TextField } from '@lp/ui-native';

import { applyApiError } from '@/shared/forms';

const EVENT_TYPES = ['Wedding', 'Engagement', 'Reception', 'Birthday', 'Anniversary', 'Corporate', 'Other'] as const;

const today = () => new Date().toISOString().slice(0, 10);

/** Form values are strings; they are converted to the API's `EventInput` on submit. */
const schema = z.object({
  title: z.string().trim().min(2, 'Give your event a name.').max(160),
  eventType: z.string().trim().min(2, 'Choose or enter the type of event.').max(120),
  eventDate: z.union([z.literal(''), z.iso.date().refine((d) => d >= today(), 'Choose today or a future date.')]),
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

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const styles = useStyles();
  return (
    <View style={styles.group}>
      <AppText accessibilityRole="header" tone="accent" variant="eyebrow">{title}</AppText>
      {children}
    </View>
  );
}

/** `defaultEventType` pre-fills the type (for example from an occasion tile on Home). */
export function EventForm({ initial, defaultEventType, submitLabel, onSubmit }: { initial?: EventView; defaultEventType?: string; submitLabel: string; onSubmit: (input: EventInput) => Promise<unknown> }) {
  const styles = useStyles();
  const startType = initial?.eventType ?? defaultEventType ?? '';
  const [formError, setFormError] = useState<string | null>(null);
  const [otherChosen, setOtherChosen] = useState(Boolean(startType && !(EVENT_TYPES as readonly string[]).includes(startType)));
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: initial?.title ?? '', eventType: startType, eventDate: initial?.eventDate ?? '', dateFlexible: initial?.dateFlexible ?? false,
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
      <Group title="The occasion">
        <Controller control={control} name="title" render={({ field }) => <TextField error={errors.title?.message} label="Event name" onBlur={field.onBlur} onChangeText={field.onChange} placeholder="Priya & Arjun's wedding" value={field.value} />} />
        <Controller control={control} name="eventType" render={({ field }) => {
          const preset = (EVENT_TYPES as readonly string[]).includes(field.value) && field.value !== 'Other';
          const chip = preset ? field.value : otherChosen || field.value ? 'Other' : undefined;
          return (
            <View style={styles.gap}>
              <ChipGroup label="Type of event" onChange={(v) => { setOtherChosen(v === 'Other'); field.onChange(v && v !== 'Other' ? v : ''); }} options={EVENT_TYPES.map((t) => ({ value: t, label: t }))} value={chip} />
              {chip === 'Other' ? <TextField error={errors.eventType?.message} label="What kind of event?" onBlur={field.onBlur} onChangeText={field.onChange} placeholder="Mehendi, sangeet, product launch…" value={field.value} /> : null}
              {chip !== 'Other' && errors.eventType ? <FormError message={errors.eventType.message ?? ''} /> : null}
            </View>
          );
        }} />
      </Group>
      <Divider />
      <Group title="When and where">
        <Controller control={control} name="eventDate" render={({ field }) => <DateField error={errors.eventDate?.message} hint="Leave empty if the date isn't fixed yet." label="Date" onChange={field.onChange} optional placeholder="Choose the date" value={field.value} />} />
        <Controller control={control} name="dateFlexible" render={({ field }) => <Checkbox checked={field.value} label="The date is flexible" onChange={field.onChange} />} />
        <Controller control={control} name="city" render={({ field }) => <TextField autoComplete="off" error={errors.city?.message} label="City" onBlur={field.onBlur} onChangeText={field.onChange} placeholder="Jaipur" value={field.value} />} />
        <Controller control={control} name="location" render={({ field }) => <TextField error={errors.location?.message} hint="Venue or area, if known." label="Venue or area" onBlur={field.onBlur} onChangeText={field.onChange} optional value={field.value} />} />
      </Group>
      <Divider />
      <Group title="Details for vendors">
        <Controller control={control} name="expectedGuests" render={({ field }) => <TextField error={errors.expectedGuests?.message} inputMode="numeric" label="Expected guests" onBlur={field.onBlur} onChangeText={field.onChange} optional placeholder="300" value={field.value} />} />
        <Controller control={control} name="budgetRange" render={({ field }) => <ChipGroup allowClear label="Budget" onChange={field.onChange} options={budgetRanges.map((b) => ({ value: b, label: budgetRangeLabels[b] }))} value={field.value} />} />
        <Controller control={control} name="notes" render={({ field }) => <TextField error={errors.notes?.message} hint="Theme, must-haves, anything vendors should know." label="Notes" multiline onBlur={field.onBlur} onChangeText={field.onChange} optional value={field.value} />} />
      </Group>
      <Button label={submitLabel} loading={isSubmitting} onPress={() => void submit()} size="lg" />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  form: { gap: t.spacing.lg },
  group: { gap: t.spacing.md },
  gap: { gap: t.spacing.sm },
}));
