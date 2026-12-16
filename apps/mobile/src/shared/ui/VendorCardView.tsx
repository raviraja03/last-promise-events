import { Image, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import type { VendorCard } from '@lp/contracts';
import { palette, radii, spacing } from '@lp/brand';
import { AppText, Card } from '@lp/ui-native';

import { mediaUrl } from '@/shared/api/apiClient';
import { formatMoney } from '@/shared/format';

export function ratingText(rating: VendorCard['rating']) {
  return rating.average === null ? 'New' : `★ ${rating.average.toFixed(1)} (${rating.count})`;
}

export function VendorCardView({ vendor }: { vendor: VendorCard }) {
  const cover = mediaUrl(vendor.coverUrl ?? vendor.logoUrl);
  return (
    <Card accessibilityLabel={`${vendor.displayName}, ${vendor.category.name} in ${vendor.city}`} onPress={() => router.push({ pathname: '/vendor/[slug]', params: { slug: vendor.slug } })}>
      {cover ? <Image accessibilityIgnoresInvertColors source={{ uri: cover }} style={styles.cover} /> : <View style={[styles.cover, styles.placeholder]}><AppText tone="accent" variant="eyebrow">{vendor.category.name.toUpperCase()}</AppText></View>}
      <AppText variant="heading">{vendor.displayName}</AppText>
      <AppText tone="muted" variant="bodySmall">{vendor.category.name} · {vendor.city}</AppText>
      <View style={styles.row}>
        <AppText tone="accent" variant="bodySmall">{ratingText(vendor.rating)}</AppText>
        {vendor.startingPrice ? <AppText variant="bodySmall">From {formatMoney(vendor.startingPrice)}</AppText> : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  cover: { aspectRatio: 16 / 9, borderRadius: radii.sm, width: '100%' },
  placeholder: { alignItems: 'center', backgroundColor: palette.charcoal, justifyContent: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm / 2 },
});
