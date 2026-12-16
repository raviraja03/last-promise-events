import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';

import { emailOnlySchema } from '@lp/contracts';
import { Button, Notice, TextField } from '@lp/ui-native';

import { FormScreen } from '@/features/auth/screens/FormScreen';
import { api, errorMessage } from '@/shared/api/apiClient';

export default function ForgotPasswordScreen() {
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(emailOnlySchema), defaultValues: { email: '' } });

  const onSubmit = handleSubmit(async ({ email }) => {
    setFormError(null);
    try {
      await api.post('/auth/password/forgot', { email });
      router.replace({ pathname: '/reset-password', params: { email } });
    } catch (error) {
      setFormError(errorMessage(error));
    }
  });

  return (
    <FormScreen eyebrow="Account help" title="Reset your password" intro="We'll email you a 6-digit code to choose a new password.">
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="email" render={({ field }) => <TextField autoCapitalize="none" autoComplete="email" error={errors.email?.message} inputMode="email" label="Email" onBlur={field.onBlur} onChangeText={field.onChange} value={field.value} />} />
      <Button disabled={isSubmitting} label={isSubmitting ? 'Sending…' : 'Send code'} onPress={() => void onSubmit()} />
    </FormScreen>
  );
}
