import { useState } from 'react';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { changePasswordSchema } from '@lp/contracts';
import { Button, Notice, Screen, TextField } from '@lp/ui-native';

import { api } from '@/shared/api/apiClient';
import { applyApiError } from '@/shared/forms';

export default function ChangePasswordScreen() {
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(changePasswordSchema), defaultValues: { currentPassword: '', newPassword: '' } });
  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.post('/auth/password/change', values);
      router.back();
    } catch (error) {
      setFormError(applyApiError(error, setError, ['currentPassword', 'newPassword']));
    }
  });
  return (
    <Screen align="top" edges={['bottom']}>
      <Notice message="Other devices signed in to your account will be signed out." />
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="currentPassword" render={({ field }) => <TextField autoComplete="current-password" error={errors.currentPassword?.message} label="Current password" onChangeText={field.onChange} secureTextEntry value={field.value} />} />
      <Controller control={control} name="newPassword" render={({ field }) => <TextField autoComplete="new-password" error={errors.newPassword?.message} hint="At least 12 characters." label="New password" onChangeText={field.onChange} secureTextEntry textContentType="newPassword" value={field.value} />} />
      <Button disabled={isSubmitting} label={isSubmitting ? 'Saving…' : 'Change password'} onPress={() => void submit()} />
    </Screen>
  );
}
