import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { colors, radii, spacing } from '@lp/brand';
import { emailSchema, fields, passwordSchema, phoneSchema } from '@lp/contracts';
import { AppText, Button, Notice, TextField } from '@lp/ui-native';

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
    <FormScreen eyebrow="LAST PROMISE" title="Create your account" intro="One account for planning, enquiries and bookings.">
      {formError ? <Notice message={formError} tone="error" /> : null}
      <Controller control={control} name="fullName" render={({ field }) => <TextField autoComplete="name" error={errors.fullName?.message} label="Full name" onBlur={field.onBlur} onChangeText={field.onChange} textContentType="name" value={field.value} />} />
      <Controller control={control} name="email" render={({ field }) => <TextField autoCapitalize="none" autoComplete="email" error={errors.email?.message} inputMode="email" label="Email" onBlur={field.onBlur} onChangeText={field.onChange} textContentType="emailAddress" value={field.value} />} />
      <Controller control={control} name="phone" render={({ field }) => <TextField autoComplete="tel" error={errors.phone?.message} hint="Optional. Include the country code, e.g. +91 98765 43210." inputMode="tel" label="Phone" onBlur={field.onBlur} onChangeText={field.onChange} textContentType="telephoneNumber" value={field.value} />} />
      <Controller control={control} name="password" render={({ field }) => <TextField autoComplete="new-password" error={errors.password?.message} hint="At least 12 characters." label="Password" onBlur={field.onBlur} onChangeText={field.onChange} secureTextEntry textContentType="newPassword" value={field.value} />} />
      <Controller control={control} name="acceptTerms" render={({ field }) => (
        <View style={styles.terms}>
          <Pressable accessibilityLabel="I agree to the LAST PROMISE terms and privacy policy" accessibilityRole="checkbox" accessibilityState={{ checked: field.value }} hitSlop={8} onPress={() => field.onChange(!field.value)} style={[styles.box, field.value && styles.boxOn]}>
            {field.value ? <AppText tone="onAccent" variant="label">✓</AppText> : null}
          </Pressable>
          <AppText style={styles.termsText} tone="muted" variant="bodySmall">I agree to the LAST PROMISE terms and privacy policy.</AppText>
        </View>
      )} />
      {errors.acceptTerms ? <AppText accessibilityRole="alert" style={{ color: '#F2A7A7' }} variant="bodySmall">{errors.acceptTerms.message}</AppText> : null}
      <Button disabled={isSubmitting} label={isSubmitting ? 'Creating account…' : 'Create account'} onPress={() => void onSubmit()} />
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  terms: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
  box: { alignItems: 'center', borderColor: colors.accent, borderRadius: radii.sm, borderWidth: 1, height: 28, justifyContent: 'center', width: 28 },
  boxOn: { backgroundColor: colors.accent },
  termsText: { flex: 1 },
});
