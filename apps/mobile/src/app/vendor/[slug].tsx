import { FlatList, Linking, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppImage, AppText, Avatar, Band, Button, Card, createStyles, Divider, EmptyState, Icon, IconButton, ListRow, Screen,
  SectionHeader, SkeletonList, Stars, StatusBarScrim, useTheme, useToast, ErrorState,
} from '@lp/ui-native';

import { useIsSignedIn } from '@/features/auth/api/me';
import { useToggleSaved, useVendor } from '@/features/catalog/api';
import { errorMessage, mediaUrl } from '@/shared/api/apiClient';
import { formatDate, formatMoney, statusLabel } from '@/shared/format';
import { useBandStatusBar } from '@/shared/ui/useBandStatusBar';

export default function VendorScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  useBandStatusBar();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const vendor = useVendor(slug);
  const signedIn = useIsSignedIn();
  const toggleSaved = useToggleSaved(slug);
  const v = vendor.data;

  const enquire = () => (signedIn ? router.push({ pathname: '/enquire/[slug]', params: { slug } }) : router.push('/login'));
  const save = () => {
    if (!v) return;
    if (!signedIn) { router.push('/login'); return; }
    toggleSaved.mutate({ businessId: v.id, saved: v.saved }, { onSuccess: () => toast.show(v.saved ? 'Removed from saved' : 'Saved to your list') });
  };
  const cover = mediaUrl(v?.coverUrl);

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ headerShown: false }} />
      <Screen
        bleed
        edges={[]}
        footer={v ? (
          <View style={styles.footer}>
            <View style={styles.flex}>
              <AppText variant="amount">{v.services[0] ? priceText(v.services[0]) : 'Price on request'}</AppText>
              <AppText tone="muted" variant="caption">No payment in the app</AppText>
            </View>
            <Button fullWidth={false} label={signedIn ? 'Request a quotation' : 'Log in to enquire'} onPress={enquire} />
          </View>
        ) : undefined}
        onRefresh={() => void vendor.refetch()}
        refreshing={vendor.isRefetching}
      >
        {vendor.isPending ? <View style={[styles.body, { paddingTop: insets.top + 72 }]}><SkeletonList count={3} label="Loading vendor" media /></View>
          : vendor.isError || !v ? <View style={[styles.body, { paddingTop: insets.top + 72 }]}><ErrorState message={errorMessage(vendor.error)} onAction={() => void vendor.refetch()} title="Couldn't load this vendor" /></View>
          : (
            <>
              {cover ? (
                <AppImage alt={`${v.displayName} cover photo`} source={{ uri: cover }} style={[styles.cover, { height: 300 + insets.top }]} />
              ) : (
                <Band underStatusBar>
                  <View style={styles.monogram}><Avatar name={v.displayName} size={88} uri={mediaUrl(v.logoUrl)} /></View>
                </Band>
              )}
              <View style={styles.body}>
                <View style={styles.titleBlock}>
                  <View style={styles.verified}>
                    <Icon color={colors.success} name="verified" size="sm" />
                    <AppText tone="success" variant="caption">Verified by LAST PROMISE</AppText>
                  </View>
                  <AppText accessibilityRole="header" variant="title">{v.displayName}</AppText>
                  <AppText tone="muted">{v.category.name} · {v.city}{v.serviceAreas.length ? `, also ${v.serviceAreas.join(', ')}` : ''}</AppText>
                  {v.rating.average === null ? <AppText tone="muted" variant="bodySmall">New on LAST PROMISE · no reviews yet</AppText> : (
                    <View style={styles.verified}>
                      <Stars rating={v.rating.average} />
                      <AppText variant="bodySmall">{v.rating.average.toFixed(1)} · {v.rating.count} review{v.rating.count === 1 ? '' : 's'}</AppText>
                    </View>
                  )}
                </View>
                {v.description ? <AppText>{v.description}</AppText> : null}

                {v.contact ? (
                  <Card variant="sunken">
                    <AppText tone="muted" variant="eyebrow">Contact</AppText>
                    {v.contact.email ? <ListRow icon="mail" onPress={() => void Linking.openURL(`mailto:${v.contact!.email}`)} title={v.contact.email} /> : null}
                    {v.contact.phone ? <ListRow icon="chat" onPress={() => void Linking.openURL(`tel:${v.contact!.phone}`)} title={v.contact.phone} /> : null}
                  </Card>
                ) : (
                  <AppText tone="muted" variant="bodySmall">Contact details are shared once you send an enquiry.</AppText>
                )}

                {v.portfolio.length ? (
                  <>
                    <SectionHeader eyebrow="Past work" title="Portfolio" />
                    {v.portfolio.map((p) => (
                      <View key={p.id} style={styles.portfolio}>
                        {p.media.length ? (
                          <FlatList
                            contentContainerStyle={styles.rail}
                            data={p.media}
                            horizontal
                            keyExtractor={(m) => m.id}
                            renderItem={({ item }) => <AppImage alt={item.caption ?? p.title} recyclingKey={item.id} source={{ uri: mediaUrl(item.url)! }} style={styles.photo} />}
                            showsHorizontalScrollIndicator={false}
                            style={styles.railList}
                          />
                        ) : null}
                        <AppText variant="heading">{p.title}</AppText>
                        {p.eventType || p.city ? <AppText tone="muted" variant="bodySmall">{[p.eventType, p.city, p.eventDate ? formatDate(p.eventDate) : null].filter(Boolean).join(' · ')}</AppText> : null}
                        {p.description ? <AppText tone="muted" variant="bodySmall">{p.description}</AppText> : null}
                      </View>
                    ))}
                  </>
                ) : null}

                {v.services.length ? <SectionHeader eyebrow="What they offer" title="Services" /> : null}
                {v.services.length ? (
                  <View>
                    {v.services.map((s, i) => (
                      <View key={s.id}>
                        {i > 0 ? <Divider /> : null}
                        <View style={styles.service}>
                          <View style={styles.serviceTop}>
                            <AppText style={styles.flex} variant="heading">{s.title}</AppText>
                            <AppText variant="amount">{priceText(s)}</AppText>
                          </View>
                          {s.description ? <AppText tone="muted" variant="bodySmall">{s.description}</AppText> : null}
                        </View>
                      </View>
                    ))}
                  </View>
                ) : null}

                <SectionHeader description="Only customers with a completed booking can review." eyebrow="Verified bookings only" title="Reviews" />
                {v.reviews.length ? v.reviews.map((r) => (
                  <Card key={r.id}>
                    <Stars rating={r.rating} />
                    {r.title ? <AppText variant="heading">{r.title}</AppText> : null}
                    {r.body ? <AppText variant="bodySmall">{r.body}</AppText> : null}
                    <AppText tone="muted" variant="caption">{r.authorName} · {formatDate(r.createdAt)}</AppText>
                    {r.vendorReply ? (
                      <View style={styles.reply}>
                        <AppText tone="muted" variant="caption">Reply from {v.displayName}</AppText>
                        <AppText variant="bodySmall">{r.vendorReply}</AppText>
                      </View>
                    ) : null}
                  </Card>
                )) : <EmptyState description="Reviews appear after completed bookings." icon="star" title="No reviews yet" />}
              </View>
            </>
          )}
      </Screen>
      <StatusBarScrim />
      <View pointerEvents="box-none" style={[styles.floating, { top: insets.top + 8 }]}>
        <IconButton icon="chevronLeft" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/explore'))} variant="onImage" />
        {v ? <IconButton color={v.saved ? colors.danger : undefined} icon={v.saved ? 'heartFilled' : 'heart'} label={v.saved ? 'Remove from saved' : 'Save vendor'} onPress={save} variant="onImage" /> : null}
      </View>
    </View>
  );
}

function priceText(s: { pricingType: string; priceMin: { amountMinor: number; currency: string } | null; priceMax: { amountMinor: number; currency: string } | null; priceUnit: string | null }) {
  if (s.pricingType === 'ON_REQUEST') return 'On request';
  const base = s.pricingType === 'RANGE' ? `${formatMoney(s.priceMin)}–${formatMoney(s.priceMax)}` : `${s.pricingType === 'STARTING_FROM' ? 'From ' : ''}${formatMoney(s.priceMin)}`;
  return s.priceUnit ? `${base} ${statusLabel(s.priceUnit)}` : base;
}

const useStyles = createStyles((t) => ({
  root: { backgroundColor: t.colors.background, flex: 1 },
  cover: { width: '100%' },
  monogram: { alignItems: 'center', paddingBottom: t.spacing.md, paddingTop: t.spacing.xxl },
  body: { gap: t.spacing.md, paddingHorizontal: t.spacing.gutter, paddingTop: t.spacing.lg },
  titleBlock: { gap: t.spacing.xs },
  verified: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  flex: { flex: 1 },
  footer: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md, width: '100%' },
  portfolio: { gap: t.spacing.xs },
  railList: { marginHorizontal: -t.spacing.gutter, marginBottom: t.spacing.xs },
  rail: { gap: t.spacing.sm, paddingHorizontal: t.spacing.gutter },
  photo: { borderRadius: t.radii.md, height: 200, width: 260 },
  service: { gap: t.spacing.xs, paddingVertical: t.spacing.md },
  serviceTop: { alignItems: 'baseline', flexDirection: 'row', gap: t.spacing.md },
  reply: { backgroundColor: t.colors.surfaceSunken, borderRadius: t.radii.sm, gap: 2, marginTop: t.spacing.xs, padding: t.spacing.sm },
  floating: { flexDirection: 'row', justifyContent: 'space-between', left: t.spacing.md, position: 'absolute', right: t.spacing.md },
}));
