import { useState } from 'react';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { emailSchema, fields, passwordSchema, phoneSchema } from '@lp/contracts';
import { Button, Checkbox, Notice, TextField } from '@lp/ui-native';

import { FormScreen } from '@/features/auth/screens/FormScreen';
import { pendingSignIn } from '@/features/auth/state/pendingSignIn';
import { api } from '@/shared/api/apiClient';
import { applyApiError } from '@/shared/forms';

const schema = z.object({
  fullName: fields.trimmed(2, 160),
  email: emailSchema,
  phone: z.union([z.literal(''), phoneSchema]),
  password: passwordSchema,
  acceptTerms: z.boolean().refine((v) => v, 'Please accept the terms to continue.'),
});
type Form = z.input<typeof schema>;

export default function RegisterScreen() {
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<Form, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { fullName: '', email: '', phone: '', password: '', acceptTerms: false },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/auth/register', { fullName: values.fullName, email: values.email, password: values.password, acceptTerms: true, ...(values.phone ? { phone: values.phone } : {}) });
      pendingSignIn.set(values.email, values.password);
      router.replace({ pathname: '/verify-email', params: { email: values.email } });
    } catch (error) {
      setFormError(applyApiError(error, setError, ['fullName', 'email', 'phone', 'password']));
    }
  });

  return (
    <FormScreen eyebrow="Join LAST PROMISE" title="Create your account" intro="One account for planning, enquiries and bookings.">
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="fullName" render={({ field }) => <TextField autoComplete="name" error={errors.fullName?.message} label="Full name" onBlur={field.onBlur} onChangeText={field.onChange} textContentType="name" value={field.value} />} />
      <Controller control={control} name="email" render={({ field }) => <TextField autoCapitalize="none" autoComplete="email" error={errors.email?.message} inputMode="email" label="Email" onBlur={field.onBlur} onChangeText={field.onChange} textContentType="emailAddress" value={field.value} />} />
      <Controller control={control} name="phone" render={({ field }) => <TextField autoComplete="tel" error={errors.phone?.message} hint="Include the country code, e.g. +91 98765 43210." optional inputMode="tel" label="Phone" onBlur={field.onBlur} onChangeText={field.onChange} textContentType="telephoneNumber" value={field.value} />} />
      <Controller control={control} name="password" render={({ field }) => <TextField autoComplete="new-password" error={errors.password?.message} hint="At least 12 characters." label="Password" onBlur={field.onBlur} onChangeText={field.onChange} secureTextEntry textContentType="newPassword" value={field.value} />} />
      <Controller control={control} name="acceptTerms" render={({ field }) => (
        <Checkbox checked={field.value} error={errors.acceptTerms?.message} label="I agree to the LAST PROMISE terms and privacy policy." onChange={field.onChange} />
      )} />
      <Button label="Create account" loading={isSubmitting} onPress={() => void onSubmit()} size="lg" />
    </FormScreen>
  );
}
