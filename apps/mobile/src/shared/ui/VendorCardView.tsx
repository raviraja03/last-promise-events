import { Image, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import type { VendorCard } from '@lp/contracts';
import { palette, radii, spacing } from '@lp/brand';
import { AppText, Card } from '@lp/ui-native';

import { mediaUrl } from '@/shared/api/apiClient';
import { formatMoney } from '@/shared/format';

export function ratingText(rating: VendorCard['rating']) {
  return rating.average === null ? 'New on LAST PROMISE' : `★ ${rating.average.toFixed(1)} (${rating.count} review${rating.count === 1 ? '' : 's'})`;
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** Round logo, or the vendor's initials when no logo was uploaded. */
export function VendorMark({ name, logoUrl, size = 52 }: { name: string; logoUrl: string | null; size?: number }) {
  const uri = mediaUrl(logoUrl);
  const box = { borderRadius: size / 2, height: size, width: size };
  if (uri) return <Image accessibilityIgnoresInvertColors source={{ uri }} style={[styles.mark, box]} />;
  return <View style={[styles.mark, box]}><AppText tone="accent" variant="label">{initials(name)}</AppText></View>;
}

export function VendorCardView({ vendor }: { vendor: VendorCard }) {
  const cover = mediaUrl(vendor.coverUrl);
  return (
    <Card accessibilityLabel={`${vendor.displayName}, ${vendor.category.name} in ${vendor.city}${vendor.startingPrice ? `, from ${formatMoney(vendor.startingPrice)}` : ''}`} onPress={() => router.push({ pathname: '/vendor/[slug]', params: { slug: vendor.slug } })}>
      {cover ? <Image accessibilityIgnoresInvertColors source={{ uri: cover }} style={styles.cover} /> : null}
      <View style={styles.row}>
        <VendorMark logoUrl={vendor.logoUrl} name={vendor.displayName} />
        <View style={styles.info}>
          <AppText numberOfLines={2} variant="heading">{vendor.displayName}</AppText>
          <AppText tone="muted" variant="bodySmall">{vendor.category.name} · {vendor.city}</AppText>
        </View>
      </View>
      <View style={styles.meta}>
        <AppText tone="accent" variant="bodySmall">{ratingText(vendor.rating)}</AppText>
        <AppText variant="bodySmall">{vendor.startingPrice ? `From ${formatMoney(vendor.startingPrice)}` : 'Price on request'}</AppText>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  cover: { aspectRatio: 16 / 9, borderRadius: radii.sm, width: '100%' },
  row: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
  mark: { alignItems: 'center', backgroundColor: palette.charcoal, borderColor: 'rgba(214, 173, 96, 0.45)', borderWidth: 1, justifyContent: 'center' },
  info: { flex: 1, gap: 2 },
  meta: { borderTopColor: 'rgba(214, 173, 96, 0.18)', borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', paddingTop: spacing.sm },
});

