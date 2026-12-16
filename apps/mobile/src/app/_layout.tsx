import { useEffect } from 'react';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useQueryClient } from '@tanstack/react-query';

import { colors } from '@lp/brand';
import { AppProviders } from '@lp/mobile-core';
import { ErrorState } from '@lp/ui-native';

import { useSessionStore } from '@/features/auth/state/useSessionStore';
import { headerOptions } from '@/shared/ui/headerOptions';

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <ErrorState message={error.message} onAction={retry} />;
}

function Navigation() {
  const restoreSession = useSessionStore((state) => state.restoreSession);
  const status = useSessionStore((state) => state.status);
  const queryClient = useQueryClient();

  useEffect(() => { void restoreSession(); }, [restoreSession]);
  // Signed out (here or by an expired token): forget everything cached for the previous user.
  useEffect(() => { if (status === 'unauthenticated') queryClient.clear(); }, [status, queryClient]);

  const signedIn = status === 'authenticated';
  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ animation: 'fade', contentStyle: { backgroundColor: colors.background }, headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="session-loading" />
        {/* Guest browsing is allowed (business decision 2026-12-16). */}
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="vendor/[slug]" options={{ ...headerOptions, animation: 'default', title: '' }} />
        {/* Reachable signed out (after registering) and signed in (unverified account). */}
        <Stack.Screen name="verify-email" options={{ ...headerOptions, animation: 'default', title: '' }} />
        <Stack.Protected guard={!signedIn} redirectTo="/home">
          <Stack.Screen name="(auth)" options={{ animation: 'slide_from_bottom' }} />
        </Stack.Protected>
        {/* Enquiries, bookings and personal events need an account. */}
        <Stack.Protected guard={signedIn} redirectTo={status === 'restoring' ? '/session-loading' : '/login'}>
          <Stack.Screen name="(account)" options={{ animation: 'default' }} />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return <AppProviders><Navigation /></AppProviders>;
}
