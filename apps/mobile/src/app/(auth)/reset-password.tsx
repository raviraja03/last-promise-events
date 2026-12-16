import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { codeSchema, passwordSchema } from '@lp/contracts';
import { Button, Notice, TextField } from '@lp/ui-native';

import { useSessionActions } from '@/features/auth/api/session';
import { FormScreen } from '@/features/auth/screens/FormScreen';
import { api } from '@/shared/api/apiClient';
import { applyApiError } from '@/shared/forms';

const schema = z.object({ code: codeSchema, newPassword: passwordSchema });

export default function ResetPasswordScreen() {
  const { email = '' } = useLocalSearchParams<{ email: string }>();
  const { signIn } = useSessionActions();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<z.input<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { code: '', newPassword: '' } });

  const onSubmit = handleSubmit(async ({ code, newPassword }) => {
    setFormError(null);
    try {
      await api.post('/auth/password/reset', { email, code, newPassword });
      await signIn(email, newPassword);
    } catch (error) {
      setFormError(applyApiError(error, setError, ['code', 'newPassword']));
    }
  });

  return (
    <FormScreen eyebrow="Account help" title="Choose a new password" intro={`If ${email} has an account, we've emailed it a 6-digit code. Other devices will be signed out.`}>
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="code" render={({ field }) => <TextField autoComplete="one-time-code" error={errors.code?.message} inputMode="numeric" label="Code" maxLength={6} onBlur={field.onBlur} onChangeText={field.onChange} textContentType="oneTimeCode" value={field.value} />} />
      <Controller control={control} name="newPassword" render={({ field }) => <TextField autoComplete="new-password" error={errors.newPassword?.message} hint="At least 12 characters." label="New password" onBlur={field.onBlur} onChangeText={field.onChange} secureTextEntry textContentType="newPassword" value={field.value} />} />
      <Button disabled={isSubmitting} label={isSubmitting ? 'Saving…' : 'Save and sign in'} onPress={() => void onSubmit()} />
    </FormScreen>
  );
}
