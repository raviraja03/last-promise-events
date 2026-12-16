import { Redirect } from 'expo-router';

import { LoadingState } from '@lp/ui-native';

import { useSessionStore } from '@/features/auth/state/useSessionStore';

export default function SessionLoadingRoute() {
  const status = useSessionStore((state) => state.status);
  if (status !== 'restoring') return <Redirect href="/home" />;
  return <LoadingState label="Restoring your session…" />;
}
