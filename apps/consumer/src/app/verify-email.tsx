import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';

import { codeSchema } from '@lp/contracts';
import { Button, Notice, TextField, TextLink } from '@lp/ui-native';

import { meKey } from '@/features/auth/api/me';
import { useSessionActions } from '@/features/auth/api/session';
import { FormScreen } from '@/features/auth/screens/FormScreen';
import { pendingSignIn } from '@/features/auth/state/pendingSignIn';
import { useSessionStore } from '@/features/auth/state/useSessionStore';
import { api, errorMessage } from '@/shared/api/apiClient';

const schema = z.object({ code: codeSchema });

/** Reached after registering (signed out) or after signing in to an unverified account (signed in). */
export default function VerifyEmailScreen() {
  const { email = '' } = useLocalSearchParams<{ email: string }>();
  const { signIn } = useSessionActions();
  const queryClient = useQueryClient();
  const signedIn = useSessionStore((s) => s.status === 'authenticated');
  const [notice, setNotice] = useState<{ message: string; tone: 'error' | 'success' } | null>(null);
  const { control, handleSubmit, formState: { errors, isSubmitting } } = useForm<z.input<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { code: '' } });

  const onSubmit = handleSubmit(async ({ code }) => {
    setNotice(null);
    try {
      await api.post('/auth/email/verify', { email, code });
      if (signedIn) {
        await queryClient.invalidateQueries({ queryKey: meKey });
        if (router.canGoBack()) router.back();
        else router.replace('/home');
        return;
      }
      const credentials = pendingSignIn.take(email);
      if (!credentials) { router.replace('/login'); return; }
      await signIn(credentials.email, credentials.password);
      // Back to where the user started (for example the vendor they wanted to contact).
      if (router.canGoBack()) router.back();
      else router.replace('/home');
    } catch (error) {
      setNotice({ message: errorMessage(error), tone: 'error' });
    }
  });

  async function resend() {
    try {
      await api.post('/auth/email/resend', { email });
      setNotice({ message: 'If the address needs verifying, a new code is on its way.', tone: 'success' });
    } catch (error) {
      setNotice({ message: errorMessage(error), tone: 'error' });
    }
  }

  return (
    <FormScreen eyebrow="One more step" title="Check your email" intro={`Enter the 6-digit code we sent to ${email}. It expires in 15 minutes.`}>
      {notice ? <Notice message={notice.message} tone={notice.tone} /> : null}
      <Controller control={control} name="code" render={({ field }) => <TextField autoComplete="one-time-code" error={errors.code?.message} inputMode="numeric" label="Verification code" maxLength={6} placeholder="6-digit code" style={{ fontSize: 22, letterSpacing: 8 }} onBlur={field.onBlur} onChangeText={field.onChange} onSubmitEditing={() => void onSubmit()} textContentType="oneTimeCode" value={field.value} />} />
      <Button label="Verify email" loading={isSubmitting} onPress={() => void onSubmit()} size="lg" />
      <TextLink accessibilityRole="button" label="Send a new code" onPress={() => void resend()} />
    </FormScreen>
  );
}
