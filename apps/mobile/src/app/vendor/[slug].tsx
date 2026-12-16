import { Image, Linking, ScrollView, StyleSheet, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';

import { palette, radii, spacing } from '@lp/brand';
import { AppText, Button, Card, Screen, SectionHeader, TextLink } from '@lp/ui-native';

import { useIsSignedIn } from '@/features/auth/api/me';
import { useToggleSaved, useVendor } from '@/features/catalog/api';
import { mediaUrl } from '@/shared/api/apiClient';
import { formatDate, formatMoney, statusLabel } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';
import { ratingText } from '@/shared/ui/VendorCardView';

export default function VendorScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const vendor = useVendor(slug);
  const signedIn = useIsSignedIn();
  const toggleSaved = useToggleSaved(slug);

  const enquire = () => (signedIn ? router.push({ pathname: '/enquire/[slug]', params: { slug } }) : router.push('/login'));

  return (
    <>
      <Stack.Screen options={{ title: vendor.data?.displayName ?? '' }} />
      <Screen align="top" edges={['bottom']} footer={vendor.data ? <Button label={signedIn ? 'Request a quotation' : 'Log in to enquire'} onPress={enquire} /> : undefined} onRefresh={() => void vendor.refetch()} refreshing={vendor.isRefetching}>
        <QueryView loadingLabel="Loading vendor" query={vendor}>
          {(v) => (
            <>
              {mediaUrl(v.coverUrl) ? <Image accessibilityIgnoresInvertColors source={{ uri: mediaUrl(v.coverUrl)! }} style={styles.cover} /> : null}
              <View style={styles.titleRow}>
                {mediaUrl(v.logoUrl) ? <Image accessibilityIgnoresInvertColors source={{ uri: mediaUrl(v.logoUrl)! }} style={styles.logo} /> : null}
                <View style={styles.flex}>
                  <AppText tone="accent" variant="eyebrow">{v.category.name.toUpperCase()} · VERIFIED</AppText>
                  <AppText accessibilityRole="header" variant="title">{v.displayName}</AppText>
                  <AppText tone="muted" variant="bodySmall">{v.city}{v.serviceAreas.length ? ` · also ${v.serviceAreas.join(', ')}` : ''}</AppText>
                </View>
              </View>
              <View style={styles.metaRow}>
                <AppText tone="accent">{ratingText(v.rating)}</AppText>
                {signedIn ? <TextLink accessibilityRole="button" label={v.saved ? '♥ Saved' : '♡ Save'} onPress={() => toggleSaved.mutate({ businessId: v.id, saved: v.saved })} /> : null}
              </View>
              {v.description ? <AppText>{v.description}</AppText> : null}

              {v.contact ? (
                <Card>
                  <AppText tone="accent" variant="eyebrow">CONTACT</AppText>
                  {v.contact.email ? <TextLink label={v.contact.email} onPress={() => void Linking.openURL(`mailto:${v.contact!.email}`)} /> : null}
                  {v.contact.phone ? <TextLink label={v.contact.phone} onPress={() => void Linking.openURL(`tel:${v.contact!.phone}`)} /> : null}
                </Card>
              ) : null}

              {v.services.length ? <SectionHeader eyebrow="What they offer" title="Services" /> : null}
              {v.services.map((s) => (
                <Card key={s.id}>
                  <AppText variant="heading">{s.title}</AppText>
                  <AppText tone="accent" variant="bodySmall">
                    {s.pricingType === 'ON_REQUEST' ? 'Price on request'
                      : s.pricingType === 'RANGE' ? `${formatMoney(s.priceMin)} – ${formatMoney(s.priceMax)}`
                      : `${s.pricingType === 'STARTING_FROM' ? 'From ' : ''}${formatMoney(s.priceMin)}`}
                    {s.priceUnit && s.pricingType !== 'ON_REQUEST' ? ` ${statusLabel(s.priceUnit)}` : ''}
                  </AppText>
                  {s.description ? <AppText tone="muted" variant="bodySmall">{s.description}</AppText> : null}
                </Card>
              ))}

              {v.portfolio.length ? <SectionHeader eyebrow="Past work" title="Portfolio" /> : null}
              {v.portfolio.map((p) => (
                <Card key={p.id}>
                  <AppText variant="heading">{p.title}</AppText>
                  {p.eventType || p.city ? <AppText tone="muted" variant="bodySmall">{[p.eventType, p.city, p.eventDate ? formatDate(p.eventDate) : null].filter(Boolean).join(' · ')}</AppText> : null}
                  {p.media.length ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      {p.media.map((m) => <Image accessibilityLabel={m.caption ?? p.title} key={m.id} source={{ uri: mediaUrl(m.url)! }} style={styles.photo} />)}
                    </ScrollView>
                  ) : null}
                  {p.description ? <AppText tone="muted" variant="bodySmall">{p.description}</AppText> : null}
                </Card>
              ))}

              <SectionHeader eyebrow="Verified bookings only" title="Reviews" />
              {v.reviews.length ? v.reviews.map((r) => (
                <Card key={r.id}>
                  <AppText accessibilityLabel={`${r.rating} out of 5 stars`} tone="accent">{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</AppText>
                  {r.title ? <AppText variant="heading">{r.title}</AppText> : null}
                  {r.body ? <AppText variant="bodySmall">{r.body}</AppText> : null}
                  <AppText tone="muted" variant="caption">{r.authorName} · {formatDate(r.createdAt)}</AppText>
                  {r.vendorReply ? <AppText style={styles.reply} tone="muted" variant="bodySmall">Reply from {v.displayName}: {r.vendorReply}</AppText> : null}
                </Card>
              )) : <AppText tone="muted">No reviews yet.</AppText>}
            </>
          )}
        </QueryView>
      </Screen>
    </>
  );
}

const styles = StyleSheet.create({
  cover: { aspectRatio: 16 / 9, borderRadius: radii.sm, width: '100%' },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
  logo: { backgroundColor: palette.charcoal, borderRadius: radii.full, height: 56, width: 56 },
  flex: { flex: 1, gap: 2 },
  metaRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  photo: { borderRadius: radii.sm, height: 140, marginRight: spacing.sm, width: 200 },
  reply: { borderLeftColor: palette.champagne, borderLeftWidth: 2, paddingLeft: spacing.sm },
});
