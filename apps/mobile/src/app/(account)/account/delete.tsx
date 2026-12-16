import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';

import { deleteAccountSchema } from '@lp/contracts';
import { AppText, Button, Notice, Screen, TextField } from '@lp/ui-native';

import { useSessionStore } from '@/features/auth/state/useSessionStore';
import { api } from '@/shared/api/apiClient';
import { applyApiError } from '@/shared/forms';

export default function DeleteAccountScreen() {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(deleteAccountSchema), defaultValues: { password: '' } });
  const submit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api.delete('/me', values);
      await useSessionStore.getState().clearSession();
      queryClient.clear();
    } catch (error) {
      setFormError(applyApiError(error, setError, ['password']));
    }
  });
  return (
    <Screen align="top" edges={['bottom']}>
      <AppText accessibilityRole="header" variant="title">Delete your account</AppText>
      <AppText tone="muted">Your name, email, phone and saved vendors are removed and you are signed out on every device. Enquiry and booking records that vendors already hold are kept, without your contact details. This cannot be undone.</AppText>
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="password" render={({ field }) => <TextField autoComplete="current-password" error={errors.password?.message} label="Confirm with your password" onChangeText={field.onChange} secureTextEntry value={field.value} />} />
      <Button disabled={isSubmitting} label={isSubmitting ? 'Deleting…' : 'Permanently delete account'} onPress={() => void submit()} variant="secondary" />
    </Screen>
  );
}
