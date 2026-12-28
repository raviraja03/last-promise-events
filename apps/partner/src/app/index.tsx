import { Redirect } from 'expo-router';

import { ErrorState, LoadingState, Screen, TextLink } from '@lp/ui-native';

import { useMe } from '@/features/auth/api/me';
import { useSessionActions } from '@/features/auth/api/session';
import { errorMessage } from '@/shared/api/apiClient';
import { useSessionStore } from '@/shared/session/useSessionStore';

/** Entry gate: decides between sign-in, email verification, business registration and the app. */
export default function IndexRoute() {
  const status = useSessionStore((state) => state.status);
  const me = useMe();
  const { signOut } = useSessionActions();

  if (status === 'restoring') return <LoadingState label="Restoring your session…" />;
  if (status !== 'authenticated') return <Redirect href="/welcome" />;
  if (me.data) {
    if (me.data.memberships.length) return <Redirect href="/dashboard" />;
    if (!me.data.emailVerified) return <Redirect href={{ pathname: '/verify-email', params: { email: me.data.email } }} />;
    return <Redirect href="/business/new" />;
  }
  if (me.isError) {
    return (
      <Screen>
        <ErrorState message={errorMessage(me.error)} onAction={() => void me.refetch()} title="Couldn't load your account" />
        <TextLink accessibilityRole="button" center label="Sign out" onPress={() => void signOut()} />
      </Screen>
    );
  }
  return <LoadingState label="Loading your business…" />;
}
