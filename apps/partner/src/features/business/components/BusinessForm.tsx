import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { emailSchema, fields, phoneSchema, type BusinessView, type Category } from '@lp/contracts';
import { Button, ChipGroup, FormError, Notice, TextField } from '@lp/ui-native';

import { applyApiError } from '@/shared/forms';

/** Areas are typed as one comma-separated line and sent as a list. */
const splitAreas = (value: string) => [...new Set(value.split(',').map((area) => area.trim()).filter(Boolean))];

const schema = z.object({
  displayName: fields.trimmed(2, 160),
  primaryCategoryId: z.string().min(1, 'Choose the category that fits best.'),
  city: z.string().trim().min(2, 'Enter your city.').max(120),
  serviceAreas: z.string().transform(splitAreas).pipe(z.array(z.string().min(2, 'Each area needs at least 2 letters.').max(120)).max(20, 'Add at most 20 areas.')),
  description: z.string().trim().max(5000),
  contactEmail: z.union([z.literal(''), emailSchema]),
  contactPhone: z.union([z.literal(''), phoneSchema]),
});
type Form = z.input<typeof schema>;
export type BusinessFormValues = z.output<typeof schema>;

export function BusinessForm({ initial, categories, submitLabel, onSubmit }: { initial?: BusinessView; categories: Category[]; submitLabel: string; onSubmit: (values: BusinessFormValues) => Promise<unknown> }) {
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form, unknown, BusinessFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      displayName: initial?.displayName ?? '', primaryCategoryId: initial?.primaryCategory.id ?? '', city: initial?.city ?? '',
      serviceAreas: initial?.serviceAreas.join(', ') ?? '', description: initial?.description ?? '',
      contactEmail: initial?.contactEmail ?? '', contactPhone: initial?.contactPhone ?? '',
    },
  });
  // Keep a category that has since been retired selectable for the business that already has it.
  const options = initial && !categories.some((c) => c.id === initial.primaryCategory.id) ? [initial.primaryCategory, ...categories] : categories;

  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await onSubmit(values);
    } catch (error) {
      setFormError(applyApiError(error, setError, ['displayName', 'primaryCategoryId', 'city', 'serviceAreas', 'description', 'contactEmail', 'contactPhone']));
    }
  });

  return (
    <>
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="displayName" render={({ field }) => <TextField error={errors.displayName?.message} label="Business name" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} />
      <Controller control={control} name="primaryCategoryId" render={({ field }) => <ChipGroup label="Main category" onChange={(id) => id && field.onChange(id)} options={options.map((c) => ({ value: c.id, label: c.name }))} value={field.value} />} />
      {errors.primaryCategoryId?.message ? <FormError message={errors.primaryCategoryId.message} /> : null}
      <Controller control={control} name="city" render={({ field }) => <TextField error={errors.city?.message} label="City" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} />
      <Controller control={control} name="serviceAreas" render={({ field }) => <TextField error={errors.serviceAreas?.message} hint="Separate places with commas, e.g. Pune, Lonavala, Goa." label="Other areas you serve" onBlur={field.onBlur} onChangeText={field.onChange} optional value={field.value} />} />
      <Controller control={control} name="description" render={({ field }) => <TextField error={errors.description?.message} hint="What you do and what makes your work special." label="About your business" multiline onBlur={field.onBlur} onChangeText={field.onChange} optional value={field.value} />} />
      <Controller control={control} name="contactEmail" render={({ field }) => <TextField autoCapitalize="none" error={errors.contactEmail?.message} hint={initial ? undefined : 'Leave empty to use your account email.'} inputMode="email" label="Contact email" onBlur={field.onBlur} onChangeText={field.onChange} optional={!initial} value={field.value} />} />
      <Controller control={control} name="contactPhone" render={({ field }) => <TextField error={errors.contactPhone?.message} hint="Include the country code, e.g. +91 98765 43210." inputMode="tel" label="Contact phone" onBlur={field.onBlur} onChangeText={field.onChange} optional value={field.value} />} />
      {/* Repeated by the button: the highlighted field may be scrolled out of view. */}
      {Object.keys(errors).length ? <FormError message="Please check the highlighted fields above." /> : null}
      <Button label={submitLabel} loading={isSubmitting} onPress={() => void submit()} size="lg" />
    </>
  );
}
