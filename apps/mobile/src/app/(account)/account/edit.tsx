import { useState } from 'react';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';

import { contactMethods, fields, phoneSchema, type Me } from '@lp/contracts';
import { Button, ChipGroup, Notice, Screen, TextField } from '@lp/ui-native';

import { meKey, useMe } from '@/features/auth/api/me';
import { api } from '@/shared/api/apiClient';
import { applyApiError } from '@/shared/forms';
import { QueryView } from '@/shared/ui/QueryView';

const schema = z.object({
  fullName: fields.trimmed(2, 160),
  city: z.string().trim().max(120),
  phone: z.union([z.literal(''), phoneSchema]),
  preferredContactMethod: z.enum(contactMethods),
});
type Form = z.input<typeof schema>;
const LABELS = { email: 'Email', phone: 'Phone call', whatsapp: 'WhatsApp' } as const;

function EditForm({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: me.profile.fullName, city: me.profile.city ?? '', phone: me.profile.phone ?? '', preferredContactMethod: me.profile.preferredContactMethod },
  });
  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const updated = await api.patch<Me>('/me', values);
      queryClient.setQueryData(meKey, updated);
      router.back();
    } catch (error) {
      setFormError(applyApiError(error, setError, ['fullName', 'city', 'phone', 'preferredContactMethod']));
    }
  });
  return (
    <>
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="fullName" render={({ field }) => <TextField error={errors.fullName?.message} label="Full name" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} />
      <Controller control={control} name="city" render={({ field }) => <TextField error={errors.city?.message} label="City" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} />
      <Controller control={control} name="phone" render={({ field }) => <TextField error={errors.phone?.message} hint="Include the country code, e.g. +91 98765 43210." inputMode="tel" label="Phone" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} />
      <Controller control={control} name="preferredContactMethod" render={({ field }) => <ChipGroup label="Vendors should contact me by" onChange={(v) => v && field.onChange(v)} options={contactMethods.map((m) => ({ value: m, label: LABELS[m] }))} value={field.value} />} />
      <Button disabled={isSubmitting} label={isSubmitting ? 'Saving…' : 'Save'} onPress={() => void submit()} />
    </>
  );
}

export default function EditProfileScreen() {
  const me = useMe();
  return <Screen align="top" edges={['bottom']}><QueryView query={me}>{(user) => <EditForm me={user} />}</QueryView></Screen>;
}
