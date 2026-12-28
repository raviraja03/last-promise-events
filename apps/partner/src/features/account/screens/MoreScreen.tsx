import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router } from 'expo-router';

import { AppText, Avatar, Badge, BottomSheet, Card, createStyles, Divider, ListRow, PageHeader, Screen } from '@lp/ui-native';

import { useMe } from '@/features/auth/api/me';
import { useSessionActions } from '@/features/auth/api/session';
import { useCan, useMembership } from '@/features/business/api';
import { useNotifications } from '@/features/notifications/api';
import { statusLabel, statusTone } from '@/shared/format';
import { useSelectedBusiness } from '@/shared/session/useSelectedBusiness';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export function MoreScreen() {
  const styles = useStyles();
  const me = useMe();
  const membership = useMembership();
  const canEdit = useCan('business.edit');
  const select = useSelectedBusiness((state) => state.select);
  const notifications = useNotifications(Boolean(membership));
  const { signOut } = useSessionActions();
  const [switching, setSwitching] = useState(false);
  useRefreshOnFocus(me, notifications);
  const memberships = me.data?.memberships ?? [];

  const confirmSignOut = () => Alert.alert('Sign out?', 'You can sign back in at any time.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Sign out', style: 'destructive', onPress: () => void signOut() }]);

  return (
    <Screen edges={['top']} onRefresh={() => void me.refetch()} refreshing={me.isRefetching}>
      <PageHeader eyebrow="Business" title="More" />
      {membership ? (
        <Card>
          <View style={styles.identity}>
            <Avatar name={membership.businessName} size={56} />
            <View style={styles.flex}>
              <AppText variant="heading">{membership.businessName}</AppText>
              <AppText tone="muted" variant="bodySmall">{statusLabel(membership.role)}</AppText>
            </View>
            <Badge label={statusLabel(membership.verificationStatus)} tone={statusTone(membership.verificationStatus)} />
          </View>
        </Card>
      ) : null}

      <AppText style={styles.groupLabel} tone="muted" variant="eyebrow">Your business</AppText>
      <View>
        {memberships.length > 1 ? <><ListRow icon="briefcase" onPress={() => setSwitching(true)} title="Switch business" value={`${memberships.length}`} /><Divider inset={40} /></> : null}
        {canEdit ? <><ListRow icon="edit" onPress={() => router.push('/profile/edit')} title="Business profile" /><Divider inset={40} /></> : null}
        <ListRow icon="bookmark" onPress={() => router.push('/services')} title="Services" />
        <Divider inset={40} />
        <ListRow icon="verified" onPress={() => router.push('/verification')} title="Verification" />
        <Divider inset={40} />
        <ListRow icon="bell" onPress={() => router.push('/notifications')} title="Notifications" value={notifications.data?.unread ? `${notifications.data.unread} new` : undefined} />
      </View>

      <AppText style={styles.groupLabel} tone="muted" variant="eyebrow">Account</AppText>
      <View>
        <ListRow icon="person" subtitle={me.data?.email} title={me.data?.profile.fullName ?? 'Your account'} />
        <Divider inset={40} />
        <ListRow icon="logout" onPress={confirmSignOut} title="Sign out" />
      </View>

      <BottomSheet onClose={() => setSwitching(false)} title="Switch business" visible={switching}>
        {memberships.map((m) => <ListRow icon={m.businessId === membership?.businessId ? 'check' : 'briefcase'} key={m.businessId} onPress={() => { select(m.businessId); setSwitching(false); }} subtitle={statusLabel(m.role)} title={m.businessName} />)}
      </BottomSheet>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  identity: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md },
  flex: { flex: 1, gap: 2 },
  groupLabel: { marginTop: t.spacing.md },
}));
