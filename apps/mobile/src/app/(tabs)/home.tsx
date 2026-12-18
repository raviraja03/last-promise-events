import { StyleSheet, View } from 'react-native';
import { Link, router } from 'expo-router';

import { layout, spacing } from '@lp/brand';
import { AppText, Badge, Button, Card, ChipGroup, Logo, Screen, SectionHeader, TextLink } from '@lp/ui-native';

import { useMe } from '@/features/auth/api/me';
import { useBookings } from '@/features/bookings/api';
import { useCategories, useVendorSearch } from '@/features/catalog/api';
import { useEnquiries } from '@/features/enquiries/api';
import { useConversations } from '@/features/inbox/api';
import { useNotifications } from '@/features/notifications/api';
import { formatDate, formatMoney, statusLabel } from '@/shared/format';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';
import { Steps } from '@/shared/ui/Steps';
import { VendorCardView } from '@/shared/ui/VendorCardView';

const HOW_IT_WORKS = [
  { label: 'Discover verified vendors' },
  { label: 'Send an enquiry for your event' },
  { label: 'Compare quotations and chat' },
  { label: 'Accept and get confirmed' },
];

export default function HomeScreen() {
  const me = useMe();
  const signedIn = Boolean(me.data);
  const categories = useCategories();
  const featured = useVendorSearch({});
  const bookings = useBookings(signedIn);
  const enquiries = useEnquiries(signedIn);
  const conversations = useConversations(signedIn);
  const notifications = useNotifications(signedIn);
  useRefreshOnFocus(bookings, enquiries, notifications);

  const upcoming = (bookings.data ?? []).filter((b) => b.status === 'CONFIRMED' || b.status === 'PENDING_VENDOR_CONFIRMATION').slice(0, 3);
  const awaitingYou = (enquiries.data ?? []).flatMap((e) => e.quotations.filter((q) => q.status === 'SENT').map((q) => ({ ...q, vendor: e.business.displayName, event: e.event.title })));
  const unread = (conversations.data ?? []).reduce((n, c) => n + c.unreadCount, 0);
  const vendors = featured.data?.pages[0]?.items.slice(0, 4) ?? [];
  const firstName = me.data?.profile.fullName.split(' ')[0];

  return (
    <Screen align="top" edges={['top']} onRefresh={() => { void featured.refetch(); void categories.refetch(); void bookings.refetch(); void enquiries.refetch(); }} refreshing={featured.isRefetching}>
      <View style={styles.topRow}>
        <Logo style={styles.logo} />
        {signedIn ? <TextLink label={notifications.data?.unread ? `🔔 ${notifications.data.unread}` : '🔔'} onPress={() => router.push('/notifications')} /> : null}
      </View>
      <View style={styles.hero}>
        <AppText tone="accent" variant="eyebrow">{firstName ? `WELCOME, ${firstName.toUpperCase()}` : 'EVENT EXPERIENCES'}</AppText>
        <AppText accessibilityRole="header" variant="display">Plan the moments{'\n'}worth keeping.</AppText>
        <AppText tone="muted">Discover verified vendors, request quotations and book with confidence.</AppText>
        <View style={styles.heroActions}>
          <Link asChild href="/explore"><Button accessibilityRole="link" label="Explore vendors" /></Link>
          {signedIn
            ? <Link asChild href="/event/new"><Button accessibilityRole="link" label="Plan a new event" variant="secondary" /></Link>
            : <Link asChild href="/welcome"><Button accessibilityRole="link" label="Log in or sign up" variant="secondary" /></Link>}
        </View>
      </View>

      {me.data && !me.data.emailVerified ? (
        <Card onPress={() => router.push({ pathname: '/verify-email', params: { email: me.data.email } })}>
          <Badge label="Action needed" />
          <AppText>Verify your email to send enquiries.</AppText>
        </Card>
      ) : null}

      {awaitingYou.length || unread ? <SectionHeader eyebrow="Needs your attention" title="Your next steps" /> : null}
      {awaitingYou.map((q) => (
        <Card key={q.id} onPress={() => router.push({ pathname: '/quotation/[id]', params: { id: q.id } })}>
          <Badge label="Quotation to review" />
          <AppText variant="heading">{q.vendor} · {formatMoney(q.total)}</AppText>
          <AppText tone="muted" variant="bodySmall">{`For ${q.event}. Accept or decline when you're ready.`}</AppText>
        </Card>
      ))}
      {unread ? (
        <Card onPress={() => router.push('/inbox')}>
          <Badge label={`${unread} unread`} />
          <AppText>You have new messages from vendors.</AppText>
        </Card>
      ) : null}

      {upcoming.length ? (
        <>
          <SectionHeader eyebrow="Your bookings" title="Coming up" />
          {upcoming.map((b) => (
            <Card key={b.id} onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}>
              <Badge label={statusLabel(b.status)} tone={b.status === 'CONFIRMED' ? 'accent' : 'muted'} />
              <AppText variant="heading">{b.business.displayName}</AppText>
              <AppText tone="muted" variant="bodySmall">{b.event.title} · {formatDate(b.serviceDate)}</AppText>
            </Card>
          ))}
        </>
      ) : null}

      {!signedIn ? (
        <>
          <SectionHeader eyebrow="How it works" title="From idea to booked" />
          <Card><Steps current={-1} steps={HOW_IT_WORKS} /></Card>
        </>
      ) : null}

      {categories.data?.length ? (
        <>
          <SectionHeader eyebrow="Browse" title="Categories" />
          <ChipGroup onChange={(slug) => slug && router.push({ pathname: '/explore', params: { category: slug } })} options={categories.data.map((c) => ({ value: c.slug, label: c.name }))} value={undefined} />
        </>
      ) : null}

      <SectionHeader action={<Link asChild href="/explore"><TextLink label="See all" /></Link>} eyebrow="Verified partners" title="Featured vendors" />
      {vendors.length ? vendors.map((v) => <VendorCardView key={v.id} vendor={v} />) : (
        <AppText tone="muted">{featured.isPending ? 'Loading vendors…' : featured.isError ? 'Vendors could not be loaded. Pull down to refresh.' : 'Verified vendors will appear here soon.'}</AppText>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  logo: { height: 44, maxWidth: layout.maxTextWidth / 2, width: '45%' },
  hero: { gap: spacing.sm, marginBottom: spacing.md },
  heroActions: { gap: spacing.sm, marginTop: spacing.md },
});
