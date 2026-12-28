import { Redirect } from 'expo-router';

import { useSessionStore } from '@/shared/session/useSessionStore';

export default function IndexRoute() {
  const status = useSessionStore((state) => state.status);
  if (status === 'restoring') return <Redirect href="/session-loading" />;
  return <Redirect href="/home" />;
}
