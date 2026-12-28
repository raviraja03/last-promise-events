import { Alert, View } from 'react-native';
import { router } from 'expo-router';

import { AppText, Avatar, Badge, Card, createStyles, Divider, ListRow, PageHeader, Screen, Skeleton } from '@lp/ui-native';

import { useIsSignedIn, useMe } from '@/features/auth/api/me';
import { useSessionActions } from '@/features/auth/api/session';
import { useNotifications } from '@/features/notifications/api';
import { SignInPrompt } from '@/shared/ui/SignInPrompt';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function ProfileScreen() {
  const styles = useStyles();
  const signedIn = useIsSignedIn();
  const me = useMe();
  const notifications = useNotifications(signedIn);
  const { signOut } = useSessionActions();
  useRefreshOnFocus(notifications);
  if (!signedIn) return <SignInPrompt description="Save vendors, track enquiries and manage your account." eyebrow="Account" icon="person" title="Profile" />;

  const confirmSignOut = () => Alert.alert('Sign out?', 'You can sign back in at any time.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() }]);
  const user = me.data;

  return (
    <Screen edges={['top']} onRefresh={() => void me.refetch()} refreshing={me.isRefetching}>
      <PageHeader eyebrow="Account" title="Profile" />
      <Card>
        {user ? (
          <View style={styles.identity}>
            <Avatar name={user.profile.fullName} size={56} />
            <View style={styles.flex}>
              <AppText variant="heading">{user.profile.fullName}</AppText>
              <AppText tone="muted" variant="bodySmall">{user.email}</AppText>
              {user.profile.phone ? <AppText tone="muted" variant="bodySmall">{user.profile.phone}</AppText> : null}
            </View>
            {user.emailVerified ? null : <Badge label="Unverified" tone="warning" />}
          </View>
        ) : <Skeleton height={56} />}
      </Card>

      <AppText style={styles.groupLabel} tone="muted" variant="eyebrow">Planning</AppText>
      <View>
        {user && !user.emailVerified ? <><ListRow icon="mail" onPress={() => router.push({ pathname: '/verify-email', params: { email: user.email } })} subtitle="Needed before sending enquiries" title="Verify your email" /><Divider inset={40} /></> : null}
        <ListRow icon="bell" onPress={() => router.push('/notifications')} title="Notifications" value={notifications.data?.unread ? `${notifications.data.unread} new` : undefined} />
        <Divider inset={40} />
        <ListRow icon="heart" onPress={() => router.push('/account/saved')} title="Saved vendors" />
      </View>

      <AppText style={styles.groupLabel} tone="muted" variant="eyebrow">Account and privacy</AppText>
      <View>
        <ListRow icon="edit" onPress={() => router.push('/account/edit')} title="Edit profile" />
        <Divider inset={40} />
        <ListRow icon="lock" onPress={() => router.push('/account/password')} title="Change password" />
        <Divider inset={40} />
        <ListRow icon="logout" onPress={confirmSignOut} title="Sign out" />
        <Divider inset={40} />
        <ListRow destructive icon="trash" onPress={() => router.push('/account/delete')} subtitle="Anonymises your account; records are kept" title="Delete account" />
      </View>

      {__DEV__ ? (
        <>
          <AppText style={styles.groupLabel} tone="muted" variant="eyebrow">Development only</AppText>
          <ListRow icon="sparkle" onPress={() => router.push('/dev/components')} title="Component library" />
        </>
      ) : null}

      <AppText align="center" style={styles.footer} tone="muted" variant="caption">LAST PROMISE · Payments are arranged directly with vendors.</AppText>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  identity: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md },
  flex: { flex: 1, gap: 2 },
  groupLabel: { marginTop: t.spacing.md },
  footer: { marginTop: t.spacing.lg },
}));
