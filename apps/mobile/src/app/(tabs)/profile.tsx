import { Alert, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { spacing } from '@lp/brand';
import { AppText, Badge, Screen, SectionHeader } from '@lp/ui-native';

import { useIsSignedIn, useMe } from '@/features/auth/api/me';
import { useSessionActions } from '@/features/auth/api/session';
import { useNotifications } from '@/features/notifications/api';
import { QueryView } from '@/shared/ui/QueryView';
import { MenuRow } from '@/shared/ui/MenuRow';
import { SignInPrompt } from '@/shared/ui/SignInPrompt';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function ProfileScreen() {
  const signedIn = useIsSignedIn();
  const me = useMe();
  const notifications = useNotifications(signedIn);
  const { signOut } = useSessionActions();
  useRefreshOnFocus(notifications);
  if (!signedIn) return <SignInPrompt description="Save vendors, track enquiries and manage your account." title="Your profile" />;

  const confirmSignOut = () => Alert.alert('Sign out?', 'You can sign back in at any time.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() }]);

  return (
    <Screen align="top" edges={['top']} onRefresh={() => void me.refetch()} refreshing={me.isRefetching}>
      <SectionHeader eyebrow="Account" title="Profile" />
      <QueryView query={me}>
        {(user) => (
          <View style={styles.identity}>
            <AppText variant="heading">{user.profile.fullName}</AppText>
            <AppText tone="muted" variant="bodySmall">{user.email}</AppText>
            {user.profile.phone ? <AppText tone="muted" variant="bodySmall">{user.profile.phone}</AppText> : null}
            {user.emailVerified ? null : <Badge label="Email not verified" tone="danger" />}
          </View>
        )}
      </QueryView>
      <View>
        {me.data && !me.data.emailVerified ? <MenuRow label="Verify your email" onPress={() => router.push({ pathname: '/verify-email', params: { email: me.data.email } })} /> : null}
        <MenuRow label="Notifications" onPress={() => router.push('/notifications')} value={notifications.data?.unread ? `${notifications.data.unread} new` : undefined} />
        <MenuRow label="Saved vendors" onPress={() => router.push('/account/saved')} />
        <MenuRow label="Edit profile" onPress={() => router.push('/account/edit')} />
        <MenuRow label="Change password" onPress={() => router.push('/account/password')} />
        <MenuRow label="Sign out" onPress={confirmSignOut} />
        <MenuRow danger label="Delete account" onPress={() => router.push('/account/delete')} />
      </View>
      <AppText style={styles.footer} tone="muted" variant="caption">LAST PROMISE · Payments are arranged directly with vendors.</AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { gap: 4 },
  footer: { marginTop: spacing.lg, textAlign: 'center' },
});
