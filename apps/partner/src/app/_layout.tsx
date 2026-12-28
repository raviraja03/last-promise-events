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

import { AppProviders, useConnectivity } from '@lp/mobile-core';
import { ErrorState, OfflineBanner, ThemeProvider, ToastProvider, useTheme } from '@lp/ui-native';

import { useMe } from '@/features/auth/api/me';
import { useSelectedBusiness } from '@/shared/session/useSelectedBusiness';
import { useSessionStore } from '@/shared/session/useSessionStore';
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
  const me = useMe();
  const restoreBusiness = useSelectedBusiness((state) => state.restore);
  const restoreSession = useSessionStore((state) => state.restoreSession);
  const status = useSessionStore((state) => state.status);
  const queryClient = useQueryClient();
  const theme = useTheme();
  const headerOptions = useHeaderOptions();

  useEffect(() => { void restoreBusiness(); void restoreSession(); }, [restoreBusiness, restoreSession]);
  // Signed out (here or by an expired token): forget everything cached for the previous user.
  useEffect(() => { if (status === 'unauthenticated') queryClient.clear(); }, [status, queryClient]);

  const base = theme.scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...base,
    colors: { ...base.colors, background: theme.colors.background, card: theme.colors.background, border: theme.colors.border, primary: theme.colors.accent, text: theme.colors.text },
  };

  const signedIn = status === 'authenticated';
  const loaded = signedIn && Boolean(me.data);
  const hasBusiness = loaded && me.data!.memberships.length > 0;
  return (
    <NavigationThemeProvider value={navigationTheme}>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ animation: 'default', contentStyle: { backgroundColor: theme.colors.background }, headerShown: false }}>
        {/* `index` waits for the session and `/me`, then sends the user to the right group. */}
        <Stack.Screen name="index" options={{ animation: 'none' }} />
        {/* Reachable signed out (after registering) and signed in (unverified account). */}
        <Stack.Screen name="verify-email" options={{ ...headerOptions, title: '' }} />
        <Stack.Protected guard={!signedIn} redirectTo="/">
          <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={loaded && !hasBusiness} redirectTo="/">
          <Stack.Screen name="(onboarding)" options={{ animation: 'fade' }} />
        </Stack.Protected>
        <Stack.Protected guard={hasBusiness} redirectTo="/">
          <Stack.Screen name="(business)" options={{ animation: 'fade' }} />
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
