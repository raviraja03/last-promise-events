import { useState } from 'react';
import { Link } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { ApiError } from '@lp/api-client';
import { emailSchema } from '@lp/contracts';
import { AppText, Button, Notice, TextField, TextLink } from '@lp/ui-native';

import { useSessionActions } from '@/features/auth/api/session';
import { FormScreen } from '@/features/auth/screens/FormScreen';

const schema = z.object({ email: emailSchema, password: z.string().min(1, 'Enter your password.') });
type Form = z.input<typeof schema>;

export function LoginScreen() {
  const { signIn } = useSessionActions();
  const [formError, setFormError] = useState<string | null>(null);
  const { control, handleSubmit, formState: { errors, isSubmitting } } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } });

  const onSubmit = handleSubmit(async ({ email, password }) => {
    setFormError(null);
    try {
      await signIn(email.trim().toLowerCase(), password);
    } catch (error) {
      setFormError(error instanceof ApiError && error.status === 401 ? 'That email and password do not match an account.' : error instanceof Error ? error.message : 'Sign in failed.');
    }
  });

  return (
    <FormScreen eyebrow="Welcome back" title="Log in" intro="Sign in to manage your leads, quotations and bookings.">
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="email" render={({ field }) => <TextField autoCapitalize="none" autoComplete="email" error={errors.email?.message} inputMode="email" label="Email" onBlur={field.onBlur} onChangeText={field.onChange} textContentType="emailAddress" value={field.value} />} />
      <Controller control={control} name="password" render={({ field }) => <TextField autoComplete="current-password" error={errors.password?.message} label="Password" onBlur={field.onBlur} onChangeText={field.onChange} onSubmitEditing={() => void onSubmit()} returnKeyType="go" secureTextEntry textContentType="password" value={field.value} />} />
      <Button label="Log in" loading={isSubmitting} onPress={() => void onSubmit()} size="lg" />
      <AppText tone="muted" variant="bodySmall">Already use the LAST PROMISE customer app? The same email and password work here.</AppText>
      <Link asChild href="/forgot-password"><TextLink label="Forgot your password?" /></Link>
      <Link asChild href="/register" replace><TextLink label="New here? Create an account" /></Link>
    </FormScreen>
  );
}
