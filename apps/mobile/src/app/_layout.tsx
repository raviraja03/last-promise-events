import { useEffect } from 'react';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

import { useSessionStore } from '@/features/auth/state/useSessionStore';
import { colors } from '@/shared/theme/tokens';
import { AppProviders } from '@/shared/providers/AppProviders';
import { ErrorState } from '@/shared/ui/ErrorState';

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <ErrorState message={error.message} onAction={retry} />;
}

function Navigation() {
  const restoreSession = useSessionStore((state) => state.restoreSession);
  const status = useSessionStore((state) => state.status);

  useEffect(() => { void restoreSession(); }, [restoreSession]);

  return (
    <>
      <StatusBar style="light" />
      <Stack screenOptions={{ animation: 'fade', contentStyle: { backgroundColor: colors.background }, headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="session-loading" />
        <Stack.Protected guard={status !== 'authenticated'} redirectTo="/(app)/(tabs)/home">
          <Stack.Screen name="(public)" />
        </Stack.Protected>
        <Stack.Protected
          guard={status === 'authenticated'}
          redirectTo={status === 'restoring' ? '/session-loading' : '/(public)/welcome'}
        >
          <Stack.Screen name="(app)" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return <AppProviders><Navigation /></AppProviders>;
}
