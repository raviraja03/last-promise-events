import { View } from 'react-native';
import { router } from 'expo-router';

import { AppText, Badge, Band, createStyles, Divider, IconButton, ListRow, Logo, MetricCard, Notice, Screen, SectionHeader, StatusBarScrim } from '@lp/ui-native';

import { useBusiness, useMembership } from '@/features/business/api';
import { useDashboard } from '@/features/dashboard/api';
import { useNotifications } from '@/features/notifications/api';
import { statusLabel, statusTone } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';
import { useBandStatusBar } from '@/shared/ui/useBandStatusBar';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export function DashboardScreen() {
  const styles = useStyles();
  useBandStatusBar();
  const membership = useMembership();
  const dashboard = useDashboard();
  const business = useBusiness();
  const notifications = useNotifications(Boolean(membership));
  useRefreshOnFocus(dashboard, notifications);

  return (
    <View style={styles.root}>
      <Screen bleed edges={[]} onRefresh={() => { void dashboard.refetch(); void notifications.refetch(); }} refreshing={dashboard.isRefetching}>
        <Band underStatusBar>
          <View style={styles.bandTop}>
            <Logo style={styles.logo} />
            <IconButton badge={notifications.data?.unread || undefined} icon="bell" label="Notifications" onPress={() => router.push('/notifications')} variant="onBand" />
          </View>
          <View style={styles.hero}>
            <AppText tone="accentOnBand" variant="eyebrow">Overview</AppText>
            <AppText accessibilityRole="header" tone="onBand" variant="title">{membership?.businessName ?? ''}</AppText>
            {membership ? <Badge label={statusLabel(membership.verificationStatus)} tone={statusTone(membership.verificationStatus)} /> : null}
          </View>
        </Band>

        <View style={styles.body}>
          <QueryView loadingLabel="Loading your overview" query={dashboard}>
            {(d) => {
              const { checklist } = d;
              const todo = [
                // `checklist.profile` also needs a logo, which cannot be uploaded from the app yet.
                { done: checklist.profile || !business.data || Boolean(business.data.description), title: 'Describe your business', subtitle: 'Tell customers what makes your work special', icon: 'edit', href: '/profile/edit' },
                { done: checklist.services, title: 'Publish a service', subtitle: 'Show customers what you offer and your prices', icon: 'briefcase', href: '/services' },
                { done: checklist.verification === 'VERIFIED', title: 'Get verified', subtitle: 'Customers only see verified businesses', icon: 'verified', href: '/verification' },
              ] as const;
              const open = todo.filter((item) => !item.done);
              return (
                <>
                  {d.pendingBookings ? <Notice message={d.pendingBookings === 1 ? 'A customer accepted your quotation and is waiting for you.' : `${d.pendingBookings} customers accepted your quotations and are waiting for you.`} title="Confirm your bookings" tone="warning" /> : null}
                  <View style={styles.grid}>
                    <MetricCard caption={`${d.openLeads} open in total`} label="New leads" onPress={() => router.push('/leads')} value={d.newLeads} />
                    <MetricCard caption="Waiting for customers" label="Quotes sent" onPress={() => router.push('/leads')} value={d.quotesAwaitingReply} />
                    <MetricCard caption="Need your answer" label="To confirm" onPress={() => router.push('/bookings')} value={d.pendingBookings} />
                    <MetricCard caption="Next 30 days" label="Upcoming" onPress={() => router.push('/bookings')} value={d.upcomingBookings} />
                    <MetricCard caption="In your inbox" label="Unread" onPress={() => router.push('/inbox')} value={d.unreadMessages} />
                    <MetricCard caption={d.rating.count === 1 ? '1 review' : `${d.rating.count} reviews`} label="Rating" value={d.rating.average === null ? null : d.rating.average.toFixed(1)} />
                  </View>
                  {open.length ? (
                    <>
                      <SectionHeader eyebrow="Get found" title="Finish setting up" />
                      <View>
                        {open.map((item, i) => (
                          <View key={item.title}>
                            {i > 0 ? <Divider inset={40} /> : null}
                            <ListRow icon={item.icon} onPress={() => router.push(item.href)} subtitle={item.subtitle} title={item.title} />
                          </View>
                        ))}
                      </View>
                    </>
                  ) : null}
                </>
              );
            }}
          </QueryView>
        </View>
      </Screen>
      <StatusBarScrim />
    </View>
  );
}

const useStyles = createStyles((t) => ({
  root: { flex: 1 },
  bandTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  logo: { height: 40, width: 128 },
  hero: { alignItems: 'flex-start', gap: t.spacing.sm, paddingBottom: t.spacing.sm, paddingTop: t.spacing.lg },
  body: { gap: t.spacing.md, paddingHorizontal: t.spacing.gutter, paddingTop: t.spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: t.spacing.sm },
}));
