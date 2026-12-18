import { useEffect, useState, type PropsWithChildren } from 'react';
import { AppState, Platform } from 'react-native';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';

/** Root providers shared by both apps: safe-area insets and the TanStack Query cache. */
export function AppProviders({ children }: PropsWithChildren) {
  const [queryClient] = useState(() => new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: 1 },
      mutations: { retry: 0 },
    },
  }));

  // React Native has no window focus: treat the app coming to the foreground as focus, so stale
  // data (new quotations, messages, booking changes) refreshes when the user returns.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (status) => {
      if (Platform.OS !== 'web') focusManager.setFocused(status === 'active');
    });
    return () => subscription.remove();
  }, []);

  return <SafeAreaProvider><QueryClientProvider client={queryClient}>{children}</QueryClientProvider></SafeAreaProvider>;
}
