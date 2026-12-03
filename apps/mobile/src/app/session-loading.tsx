import { Redirect } from 'expo-router';

import { useSessionStore } from '@/features/auth/state/useSessionStore';
import { LoadingState } from '@/shared/ui/LoadingState';

export default function SessionLoadingRoute() {
  const status = useSessionStore((state) => state.status);
  if (status === 'authenticated') return <Redirect href="/(app)/(tabs)/home" />;
  if (status === 'unauthenticated' || status === 'unavailable') return <Redirect href="/(public)/welcome" />;
  return <LoadingState label="Restoring your session…" />;
}
