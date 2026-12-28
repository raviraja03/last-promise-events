import { FlatList, Pressable, View } from 'react-native';
import { Link, router } from 'expo-router';

import { brandImages } from '@lp/brand';
import {
  AppImage, AppText, Band, Button, Card, ChipGroup, createStyles, IconButton, Logo, Notice, Screen, SearchBar,
  SectionHeader, Skeleton, StatusBarScrim, StatusTimeline, TextLink,
} from '@lp/ui-native';

import { useMe } from '@/features/auth/api/me';
import { useBookings } from '@/features/bookings/api';
import { useCategories, useVendorSearch } from '@/features/catalog/api';
import { useEnquiries } from '@/features/enquiries/api';
import { useConversations } from '@/features/inbox/api';
import { useNotifications } from '@/features/notifications/api';
import { BookingCard, QuotationCard, VendorCard } from '@/shared/ui/cards';
import { useBandStatusBar } from '@/shared/ui/useBandStatusBar';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

const HOW_IT_WORKS = [
  { label: 'Discover verified vendors', detail: 'Every vendor is reviewed by our team before they appear.' },
  { label: 'Send one enquiry per vendor', detail: 'Share your date, city and guest count once; vendors reply in the app.' },
  { label: 'Compare quotations', detail: 'Itemised prices and terms, side by side, with chat for questions.' },
  { label: 'Accept and get confirmed', detail: 'The vendor confirms your date. Payment is arranged directly with them.' },
];

/** Occasion tiles use the website's service photography. */
const OCCASIONS = [
  { label: 'Weddings', eventType: 'Wedding', image: brandImages.wedding },
  { label: 'Corporate', eventType: 'Corporate', image: brandImages.corporate },
  { label: 'Private celebrations', eventType: 'Private celebration', image: brandImages.private },
  { label: 'Digital experiences', eventType: 'Digital experience', image: brandImages.digital },
];

export default function HomeScreen() {
  const styles = useStyles();
  useBandStatusBar();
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
  const vendors = featured.data?.pages[0]?.items.slice(0, 8) ?? [];
  const firstName = me.data?.profile.fullName.split(' ')[0];

  const refresh = () => { void featured.refetch(); void categories.refetch(); void bookings.refetch(); void enquiries.refetch(); void conversations.refetch(); };

  return (
    <View style={styles.root}>
    <Screen bleed edges={[]} onRefresh={refresh} refreshing={featured.isRefetching}>
      <Band image={brandImages.hero} underStatusBar>
        <View style={styles.bandTop}>
          <Logo style={styles.logo} />
          {signedIn
            ? <IconButton badge={notifications.data?.unread || undefined} icon="bell" label="Notifications" onPress={() => router.push('/notifications')} variant="onBand" />
            : <Link asChild href="/welcome"><TextLink label="Log in" tone="onBand" /></Link>}
        </View>
        <View style={styles.hero}>
          <AppText tone="accentOnBand" variant="eyebrow">{firstName ? `Welcome back, ${firstName}` : 'Event experiences'}</AppText>
          <AppText accessibilityRole="header" tone="onBand" variant="display">Plan the moments worth keeping.</AppText>
          <SearchBar label="Search vendors" onPressAsButton={() => router.push('/explore')} placeholder="Florists, venues, photographers…" tone="onBand" />
        </View>
      </Band>

      <View style={styles.body}>
        {me.data && !me.data.emailVerified ? (
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/verify-email', params: { email: me.data.email } })}>
            <Notice message="Verify your email to send enquiries. Tap to enter your code." title="One step left" tone="warning" />
          </Pressable>
        ) : null}

        {awaitingYou.length || unread ? <SectionHeader eyebrow="Needs your attention" title="Your next steps" /> : null}
        {awaitingYou.map((q) => <QuotationCard caption={`For ${q.event} · review and respond`} id={q.id} key={q.id} status={q.status} total={q.total} vendor={q.vendor} />)}
        {unread ? (
          <Card accessibilityHint="Opens your inbox" accessibilityLabel={`${unread} unread message${unread === 1 ? '' : 's'}`} onPress={() => router.push('/inbox')} variant="sunken">
            <AppText variant="heading">{unread} unread message{unread === 1 ? '' : 's'}</AppText>
            <AppText tone="muted" variant="bodySmall">Vendors have replied to your enquiries.</AppText>
          </Card>
        ) : null}

        {upcoming.length ? (
          <>
            <SectionHeader action={<Link asChild href="/events"><TextLink label="All" /></Link>} eyebrow="Your bookings" title="Coming up" />
            {upcoming.map((b) => <BookingCard booking={b} key={b.id} />)}
          </>
        ) : null}

        <SectionHeader description={signedIn ? 'Start an event and invite vendors to quote.' : 'See vendors for every kind of occasion.'} eyebrow="Begin planning" title="Plan by occasion" />
        <FlatList
          contentContainerStyle={styles.rail}
          data={OCCASIONS}
          horizontal
          keyExtractor={(o) => o.label}
          renderItem={({ item }) => (
            <Pressable
              accessibilityHint={signedIn ? 'Starts a new event of this type' : 'Opens vendor search'}
              accessibilityLabel={item.label}
              accessibilityRole="button"
              onPress={() => (signedIn ? router.push({ pathname: '/event/new', params: { eventType: item.eventType } }) : router.push('/explore'))}
              style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
            >
              <AppImage decorative source={item.image} style={styles.tileImage} />
              <View style={styles.tileScrim} />
              <AppText style={styles.tileLabel} tone="onBand" variant="headline">{item.label}</AppText>
            </Pressable>
          )}
          showsHorizontalScrollIndicator={false}
          style={styles.railList}
        />

        {categories.data?.length ? (
          <>
            <SectionHeader eyebrow="Browse" title="By category" />
            <ChipGroup onChange={(slug) => slug && router.push({ pathname: '/explore', params: { category: slug } })} options={categories.data.map((c) => ({ value: c.slug, label: c.name }))} scroll value={undefined} />
          </>
        ) : null}

        <SectionHeader action={<Link asChild href="/explore"><TextLink icon="arrowRight" label="See all" /></Link>} eyebrow="Verified partners" title="Featured vendors" />
        {featured.isPending ? <Skeleton height={120} radius={8} /> : vendors.length ? (
          <FlatList
            contentContainerStyle={styles.rail}
            data={vendors}
            horizontal
            keyExtractor={(v) => v.id}
            renderItem={({ item }) => <VendorCard vendor={item} width={300} />}
            showsHorizontalScrollIndicator={false}
            style={styles.railList}
          />
        ) : (
          <AppText tone="muted">{featured.isError ? 'Vendors could not be loaded. Pull down to refresh.' : 'Verified vendors will appear here soon.'}</AppText>
        )}

        {!signedIn ? (
          <>
            <SectionHeader eyebrow="How it works" title="From idea to booked" />
            <Card><StatusTimeline current={-1} steps={HOW_IT_WORKS} /></Card>
            <Link asChild href="/register"><Button accessibilityRole="link" label="Create a free account" /></Link>
          </>
        ) : null}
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
  hero: { gap: t.spacing.md, paddingBottom: t.spacing.sm, paddingTop: t.spacing.xxl },
  body: { gap: t.spacing.md, paddingHorizontal: t.spacing.gutter, paddingTop: t.spacing.sm },
  railList: { marginHorizontal: -t.spacing.gutter },
  rail: { gap: t.spacing.md, paddingHorizontal: t.spacing.gutter },
  tile: { borderRadius: t.radii.md, height: 200, overflow: 'hidden', width: 160 },
  pressed: { opacity: t.opacity.pressed },
  tileImage: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  tileScrim: { backgroundColor: 'rgba(8, 8, 8, 0.38)', bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  tileLabel: { bottom: t.spacing.md, left: t.spacing.md, position: 'absolute', right: t.spacing.md },
}));
