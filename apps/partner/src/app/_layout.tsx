import { useEffect } from 'react';
import { CormorantGaramond_500Medium, CormorantGaramond_500Medium_Italic } from '@expo-google-fonts/cormorant-garamond';
import { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold } from '@expo-google-fonts/manrope';
import { useFonts } from 'expo-font';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

import { AppProviders } from '@lp/mobile-core';
import { ErrorState, ThemeProvider, ToastProvider, useTheme } from '@lp/ui-native';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return <ErrorState message={error.message} onAction={retry} />;
}

function Navigation() {
  const { colors } = useTheme();
  return (
    <>
      {/* The only screen so far is the dark brand band, which needs light icons in both themes. */}
      <StatusBar style="light" />
      <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background }, headerShown: false }} />
    </>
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
