import { useEffect } from 'react';
import { CormorantGaramond_500Medium, CormorantGaramond_500Medium_Italic } from '@expo-google-fonts/cormorant-garamond';
import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold } from '@expo-google-fonts/manrope';
import { useQueryClient } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppProviders } from '@lp/mobile-core';
import { ErrorState, OfflineBanner, ThemeProvider, ToastProvider, useTheme } from '@lp/ui-native';

import { useSessionStore } from '@/features/auth/state/useSessionStore';
import { useConnectivity } from '@/shared/connectivity';
import { useHeaderOptions } from '@/shared/ui/headerOptions';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <ErrorState message={error.message} onAction={retry} />;
}

function Offline() {
  const offline = useConnectivity((s) => s.offline);
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  if (!offline) return null;
  return (
    <View style={{ paddingTop: insets.top, position: 'absolute', left: 0, right: 0, top: 0 }}>
      <OfflineBanner onRetry={() => void queryClient.refetchQueries({ type: 'active' })} visible />
    </View>
  );
}

function Navigation() {
  const restoreSession = useSessionStore((state) => state.restoreSession);
  const status = useSessionStore((state) => state.status);
  const queryClient = useQueryClient();
  const theme = useTheme();
  const headerOptions = useHeaderOptions();

  useEffect(() => { void restoreSession(); }, [restoreSession]);
  // Signed out (here or by an expired token): forget everything cached for the previous user.
  useEffect(() => { if (status === 'unauthenticated') queryClient.clear(); }, [status, queryClient]);

  const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...base,
    colors: { ...base.colors, background: theme.colors.background, card: theme.colors.background, border: theme.colors.border, primary: theme.colors.accent, text: theme.colors.text },
  };

  const signedIn = status === 'authenticated';
  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ animation: 'default', contentStyle: { backgroundColor: theme.colors.background }, headerShown: false }}>
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        <Stack.Screen name="session-loading" options={{ animation: 'none' }} />
        {/* Guest browsing is allowed (business decision 2026-12-16). */}
        <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
        <Stack.Screen name="vendor/[slug]" options={{ headerShown: false }} />
        {/* Reachable signed out (after registering) and signed in (unverified account). */}
        <Stack.Screen name="verify-email" options={{ ...headerOptions, title: '' }} />
        {/* Development-only component library; unreachable in production builds. */}
        <Stack.Protected guard={__DEV__}>
          <Stack.Screen name="dev/components" options={{ ...headerOptions, title: 'Component library' }} />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn} redirectTo="/home">
          <Stack.Screen name="(auth)" options={{ animation: 'slide_from_bottom' }} />
        </Stack.Protected>
        {/* Enquiries, bookings and personal events need an account. */}
        <Stack.Protected guard={signedIn} redirectTo={status === 'restoring' ? '/session-loading' : '/login'}>
          <Stack.Screen name="(account)" />
        </Stack.Protected>
      </Stack>
      <Offline />
    </NavigationThemeProvider>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    CormorantGaramond_500Medium, CormorantGaramond_500Medium_Italic,
    Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold,
  });
  const ready = fontsLoaded || Boolean(fontError);
  useEffect(() => { if (ready) void SplashScreen.hideAsync().catch(() => undefined); }, [ready]);
  // Hold the splash screen until the brand fonts are ready (falls back to system fonts on error).
  if (!ready) return null;
  return (
    <AppProviders>
      <ThemeProvider>
        <ToastProvider>
          <Navigation />
        </ToastProvider>
      </ThemeProvider>
    </AppProviders>
  );
}
