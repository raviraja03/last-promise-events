import { StyleSheet, View } from 'react-native';
import { Link, router } from 'expo-router';

import { layout, spacing } from '@lp/brand';
import { AppText, Badge, Button, Card, ChipGroup, Logo, Screen, SectionHeader, TextLink } from '@lp/ui-native';

import { useMe } from '@/features/auth/api/me';
import { useBookings } from '@/features/bookings/api';
import { useCategories, useVendorSearch } from '@/features/catalog/api';
import { formatDate, statusLabel } from '@/shared/format';
import { VendorCardView } from '@/shared/ui/VendorCardView';

export default function HomeScreen() {
  const me = useMe();
  const categories = useCategories();
  const featured = useVendorSearch({});
  const bookings = useBookings(Boolean(me.data));
  const upcoming = (bookings.data ?? []).filter((b) => b.status === 'CONFIRMED' || b.status === 'PENDING_VENDOR_CONFIRMATION').slice(0, 3);
  const vendors = featured.data?.pages[0]?.items.slice(0, 4) ?? [];
  const refreshing = featured.isRefetching || categories.isRefetching;

  return (
    <Screen align="top" edges={['top']} onRefresh={() => { void featured.refetch(); void categories.refetch(); void bookings.refetch(); }} refreshing={refreshing}>
      <View style={styles.hero}>
        <Logo style={styles.logo} />
        <AppText tone="accent" variant="eyebrow">{me.data ? `WELCOME, ${me.data.profile.fullName.split(' ')[0]?.toUpperCase()}` : 'EVENT EXPERIENCES'}</AppText>
        <AppText accessibilityRole="header" variant="display">Plan the moments{'\n'}worth keeping.</AppText>
        <AppText tone="muted">Discover verified vendors, request quotations and book with confidence.</AppText>
        <View style={styles.heroActions}>
          <Link asChild href="/explore"><Button accessibilityRole="link" label="Explore vendors" /></Link>
          {me.data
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

      {upcoming.length ? (
        <>
          <SectionHeader eyebrow="Your bookings" title="Coming up" />
          {upcoming.map((b) => (
            <Card key={b.id} onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}>
              <Badge label={statusLabel(b.status)} />
              <AppText variant="heading">{b.business.displayName}</AppText>
              <AppText tone="muted" variant="bodySmall">{b.event.title} · {formatDate(b.serviceDate)}</AppText>
            </Card>
          ))}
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
        <AppText tone="muted">{featured.isPending ? 'Loading vendors…' : featured.isError ? 'Vendors could not be loaded. Pull to refresh.' : 'Verified vendors will appear here soon.'}</AppText>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: spacing.sm, marginBottom: spacing.md },
  logo: { alignSelf: 'flex-start', height: 48, marginBottom: spacing.md, maxWidth: layout.maxTextWidth / 2, width: '50%' },
  heroActions: { gap: spacing.sm, marginTop: spacing.md },
});
