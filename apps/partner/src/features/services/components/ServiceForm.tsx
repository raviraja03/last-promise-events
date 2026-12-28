import { useState } from 'react';
import { View } from 'react-native';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { priceUnits, pricingTypes, type Category, type ServiceInput, type VendorServiceView } from '@lp/contracts';
import { Button, Checkbox, ChipGroup, createStyles, FormError, Notice, TextField } from '@lp/ui-native';

import { statusLabel } from '@/shared/format';
import { applyApiError } from '@/shared/forms';

const price = z.union([z.literal(''), z.string().trim().regex(/^\d{1,9}(\.\d{1,2})?$/, 'Enter an amount, e.g. 25000.')]);

/** Form values are strings (rupees); they are converted to the API's `ServiceInput` on submit. */
const schema = z.object({
  categoryId: z.string().min(1, 'Choose a category.'),
  title: z.string().trim().min(2, 'Give the service a name.').max(160),
  description: z.string().trim().max(5000),
  pricingType: z.enum(pricingTypes),
  priceMin: price,
  priceMax: price,
  priceUnit: z.enum(priceUnits).optional(),
  published: z.boolean(),
}).refine((v) => v.pricingType === 'ON_REQUEST' || v.priceMin !== '', { message: 'Enter a price.', path: ['priceMin'] })
  .refine((v) => v.pricingType !== 'RANGE' || (v.priceMax !== '' && Number(v.priceMax) >= Number(v.priceMin)), { message: 'Enter an amount at least as high as the lowest price.', path: ['priceMax'] });
type Form = z.input<typeof schema>;

const rupees = (money: { amountMinor: number } | null | undefined) => (money ? String(money.amountMinor / 100) : '');

export function ServiceForm({ initial, categories, defaultCategoryId, onSubmit }: { initial?: VendorServiceView; categories: Category[]; defaultCategoryId?: string; onSubmit: (input: ServiceInput) => Promise<unknown> }) {
  const styles = useStyles();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      categoryId: initial?.categoryId ?? defaultCategoryId ?? '', title: initial?.title ?? '', description: initial?.description ?? '',
      pricingType: initial?.pricingType ?? 'STARTING_FROM', priceMin: rupees(initial?.priceMin), priceMax: rupees(initial?.priceMax),
      priceUnit: initial?.priceUnit ?? undefined, published: initial ? initial.status === 'PUBLISHED' : true,
    },
  });
  const pricingType = useWatch({ control, name: 'pricingType' });
  const priced = pricingType !== 'ON_REQUEST';
  const range = pricingType === 'RANGE';

  const submit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await onSubmit({
        categoryId: v.categoryId, title: v.title, description: v.description || undefined, pricingType: v.pricingType,
        priceMin: v.pricingType !== 'ON_REQUEST' ? Number(v.priceMin) : undefined, priceMax: v.pricingType === 'RANGE' ? Number(v.priceMax) : undefined,
        priceUnit: v.pricingType !== 'ON_REQUEST' ? v.priceUnit : undefined, status: v.published ? 'PUBLISHED' : 'DRAFT',
      });
    } catch (error) {
      setFormError(applyApiError(error, setError, ['categoryId', 'title', 'description', 'priceMin', 'priceMax', 'priceUnit']));
    }
  });

  return (
    <>
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="title" render={({ field }) => <TextField error={errors.title?.message} label="Service name" onBlur={field.onBlur} onChangeText={field.onChange} placeholder="For example: full-day wedding photography" value={field.value} />} />
      <Controller control={control} name="categoryId" render={({ field }) => <ChipGroup label="Category" onChange={(id) => id && field.onChange(id)} options={categories.map((c) => ({ value: c.id, label: c.name }))} value={field.value} />} />
      {errors.categoryId?.message ? <FormError message={errors.categoryId.message} /> : null}
      <Controller control={control} name="description" render={({ field }) => <TextField error={errors.description?.message} hint="What is included." label="Description" multiline onBlur={field.onBlur} onChangeText={field.onChange} optional value={field.value} />} />
      <Controller control={control} name="pricingType" render={({ field }) => <ChipGroup label="Pricing" onChange={(v) => v && field.onChange(v)} options={pricingTypes.map((p) => ({ value: p, label: p === 'STARTING_FROM' ? 'Starting from' : statusLabel(p) }))} value={field.value} />} />
      {priced ? (
        <>
          <View style={styles.row}>
            <View style={styles.flex}><Controller control={control} name="priceMin" render={({ field }) => <TextField error={errors.priceMin?.message} inputMode="decimal" label={range ? 'Lowest (₹)' : 'Price (₹)'} onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} /></View>
            {range ? <View style={styles.flex}><Controller control={control} name="priceMax" render={({ field }) => <TextField error={errors.priceMax?.message} inputMode="decimal" label="Highest (₹)" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} /></View> : null}
          </View>
          <Controller control={control} name="priceUnit" render={({ field }) => <ChipGroup allowClear label="Charged" onChange={field.onChange} options={priceUnits.map((u) => ({ value: u, label: statusLabel(u) }))} value={field.value} />} />
        </>
      ) : null}
      <Controller control={control} name="published" render={({ field }) => <Checkbox checked={field.value} label="Show this service on my profile" onChange={field.onChange} />} />
      {/* Repeated by the button: the highlighted field may be scrolled out of view. */}
      {Object.keys(errors).length ? <FormError message="Please check the highlighted fields above." /> : null}
      <Button label="Save service" loading={isSubmitting} onPress={() => void submit()} size="lg" />
    </>
  );
}

const useStyles = createStyles((t) => ({ row: { flexDirection: 'row', gap: t.spacing.sm }, flex: { flex: 1 } }));
