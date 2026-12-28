import { useState } from 'react';
import { View } from 'react-native';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import type { QuotationInput, QuotationView, VendorServiceView } from '@lp/contracts';
import { AppText, Button, Card, Chip, createStyles, DateField, Detail, FormError, Notice, TextField, TextLink, todayIso } from '@lp/ui-native';

import { formatMoney } from '@/shared/format';
import { applyApiError } from '@/shared/forms';

const AMOUNT = /^\d{1,9}(\.\d{1,2})?$/;
const amount = z.string().trim().regex(AMOUNT, 'Enter an amount, e.g. 25000.');
const optionalAmount = z.union([z.literal(''), amount]);
const toNumber = (value: string) => (AMOUNT.test(value.trim()) ? Number(value) : 0);
const paise = (value: string) => Math.round(toNumber(value) * 100);

/** Form values are strings (rupees); they are converted to the API's `QuotationInput` on submit. */
const schema = z.object({
  items: z.array(z.object({
    description: z.string().trim().min(2, 'Describe this item.').max(300),
    quantity: z.string().trim().regex(/^\d{1,5}(\.\d{1,2})?$/, 'Enter a number.').refine((v) => Number(v) > 0, 'Enter more than 0.'),
    unitPrice: amount,
  })).min(1, 'Add at least one item.').max(50),
  discount: optionalAmount,
  tax: optionalAmount,
  taxNote: z.string().trim().max(200),
  validUntil: z.union([z.literal(''), z.iso.date().refine((d) => d >= todayIso(), 'Choose today or a later date.')]),
  terms: z.string().trim().max(5000),
}).refine((v) => paise(v.discount) <= subtotalOf(v.items), { message: 'The discount cannot be larger than the subtotal.', path: ['discount'] });
type Form = z.input<typeof schema>;

/** Same rounding as the server, which recalculates every total when saving. */
function subtotalOf(items: { quantity: string; unitPrice: string }[]) {
  return items.reduce((sum, item) => sum + Math.round((Number(item.quantity) || 0) * paise(item.unitPrice)), 0);
}

const rupees = (minor: number) => (minor ? String(minor / 100) : '');
const EMPTY_ITEM = { description: '', quantity: '1', unitPrice: '' };

/** `initial` pre-fills the form, from the draft being edited or the version being revised. */
export function QuotationForm({ leadId, initial, services, onSubmit }: { leadId: string; initial?: QuotationView; services: VendorServiceView[]; onSubmit: (input: QuotationInput) => Promise<unknown> }) {
  const styles = useStyles();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      items: initial?.items.map((i) => ({ description: i.description, quantity: String(i.quantity), unitPrice: String(i.unitPrice.amountMinor / 100) })) ?? [EMPTY_ITEM],
      discount: rupees(initial?.discount.amountMinor ?? 0), tax: rupees(initial?.tax.amountMinor ?? 0), taxNote: initial?.taxNote ?? '',
      validUntil: initial?.validUntil && initial.validUntil >= todayIso() ? initial.validUntil : '', terms: initial?.terms ?? '',
    },
  });
  const { fields, append, remove, update } = useFieldArray({ control, name: 'items' });
  const watched = useWatch({ control });
  const items = (watched.items ?? []).map((i) => ({ description: i.description ?? '', quantity: i.quantity ?? '', unitPrice: i.unitPrice ?? '' }));
  const subtotal = subtotalOf(items);
  const total = subtotal - paise(watched.discount ?? '') + paise(watched.tax ?? '');

  function addService(service: VendorServiceView) {
    const item = { description: service.title, quantity: '1', unitPrice: rupees(service.priceMin?.amountMinor ?? 0) };
    const last = items.length - 1;
    // Fill an untouched blank row instead of leaving it behind.
    if (last >= 0 && !items[last]!.description && !items[last]!.unitPrice) update(last, item);
    else append(item);
  }

  const submit = handleSubmit(async (v) => {
    setFormError(null);
    try {
      await onSubmit({
        enquiryId: leadId,
        items: v.items.map((i) => ({ description: i.description, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice) })),
        discount: v.discount ? Number(v.discount) : undefined, tax: v.tax ? Number(v.tax) : undefined, taxNote: v.taxNote || undefined,
        validUntil: v.validUntil || undefined, terms: v.terms || undefined,
      });
    } catch (error) {
      setFormError(applyApiError(error, setError, ['discount', 'tax', 'taxNote', 'validUntil', 'terms']));
    }
  });

  return (
    <>
      {formError ? <Notice message={formError} tone="error" /> : null}
      <AppText accessibilityRole="header" tone="accent" variant="eyebrow">Items</AppText>
      {services.length ? (
        <View style={styles.chips}>
          {services.map((s) => <Chip icon="plus" key={s.id} label={s.title} onPress={() => addService(s)} role="button" />)}
        </View>
      ) : null}
      {fields.map((row, index) => {
        const rowErrors = errors.items?.[index];
        return (
          <Card key={row.id}>
            <Controller control={control} name={`items.${index}.description`} render={({ field }) => <TextField error={rowErrors?.description?.message} label={`Item ${index + 1}`} onBlur={field.onBlur} onChangeText={field.onChange} placeholder="For example: stage and floral decor" value={field.value} />} />
            <View style={styles.row}>
              <View style={styles.quantity}><Controller control={control} name={`items.${index}.quantity`} render={({ field }) => <TextField error={rowErrors?.quantity?.message} inputMode="decimal" label="Quantity" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} /></View>
              <View style={styles.price}><Controller control={control} name={`items.${index}.unitPrice`} render={({ field }) => <TextField error={rowErrors?.unitPrice?.message} inputMode="decimal" label="Price each (₹)" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} /></View>
            </View>
            {fields.length > 1 ? <TextLink accessibilityLabel={`Remove item ${index + 1}`} accessibilityRole="button" label="Remove" onPress={() => remove(index)} tone="danger" /> : null}
          </Card>
        );
      })}
      {errors.items?.message ? <FormError message={errors.items.message} /> : null}
      {fields.length < 50 ? <Button icon="plus" label="Add an item" onPress={() => append(EMPTY_ITEM)} variant="secondary" /> : null}

      <AppText accessibilityRole="header" tone="accent" variant="eyebrow">Adjustments</AppText>
      <Controller control={control} name="discount" render={({ field }) => <TextField error={errors.discount?.message} inputMode="decimal" label="Discount (₹)" onBlur={field.onBlur} onChangeText={field.onChange} optional value={field.value} />} />
      <Controller control={control} name="tax" render={({ field }) => <TextField error={errors.tax?.message} inputMode="decimal" label="Tax (₹)" onBlur={field.onBlur} onChangeText={field.onChange} optional value={field.value} />} />
      <Controller control={control} name="taxNote" render={({ field }) => <TextField error={errors.taxNote?.message} label="Tax note" onBlur={field.onBlur} onChangeText={field.onChange} optional placeholder="For example: GST 18%" value={field.value} />} />

      <AppText accessibilityRole="header" tone="accent" variant="eyebrow">Conditions</AppText>
      <Controller control={control} name="validUntil" render={({ field }) => <DateField error={errors.validUntil?.message} label="Valid until" onChange={field.onChange} optional value={field.value} />} />
      <Controller control={control} name="terms" render={({ field }) => <TextField error={errors.terms?.message} hint="Payment schedule, what is included, cancellation." label="Terms" multiline onBlur={field.onBlur} onChangeText={field.onChange} optional value={field.value} />} />

      <Card variant="sunken">
        <Detail label="Subtotal" value={formatMoney({ amountMinor: subtotal })} />
        <Detail label="Total" strong value={formatMoney({ amountMinor: total })} />
      </Card>
      {/* Repeated by the button: the highlighted field may be scrolled out of view. */}
      {Object.keys(errors).length ? <FormError message="Please check the highlighted fields above." /> : null}
      <Button label="Save and review" loading={isSubmitting} onPress={() => void submit()} size="lg" />
      <AppText align="center" tone="muted" variant="caption">The customer sees nothing until you send it.</AppText>
    </>
  );
}

const useStyles = createStyles((t) => ({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm },
  row: { flexDirection: 'row', gap: t.spacing.sm },
  quantity: { flex: 2 },
  price: { flex: 3 },
}));
