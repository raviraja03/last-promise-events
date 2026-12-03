import { Redirect } from 'expo-router';

import { useSessionStore } from '@/features/auth/state/useSessionStore';

export default function IndexRoute() {
  const status = useSessionStore((state) => state.status);
  if (status === 'authenticated') return <Redirect href="/(app)/(tabs)/home" />;
  if (status === 'unauthenticated' || status === 'unavailable') return <Redirect href="/(public)/welcome" />;
  return <Redirect href="/session-loading" />;
}
