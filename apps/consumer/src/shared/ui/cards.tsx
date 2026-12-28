import { View } from 'react-native';
import { router } from 'expo-router';

import type { BookingView, EventView, VendorCard as VendorCardData } from '@lp/contracts';
import { AppImage, AppText, Avatar, Badge, Card, createStyles, Icon, useTheme } from '@lp/ui-native';

import { mediaUrl } from '@/shared/api/apiClient';
import { formatDate, formatMoney, statusLabel, statusTone } from '@/shared/format';

export function ratingText(rating: VendorCardData['rating']) {
  return rating.average === null ? 'New' : `${rating.average.toFixed(1)} (${rating.count})`;
}

function Rating({ rating }: { rating: VendorCardData['rating'] }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View accessibilityLabel={rating.average === null ? 'New vendor, no reviews yet' : `Rated ${rating.average.toFixed(1)} from ${rating.count} review${rating.count === 1 ? '' : 's'}`} accessible style={styles.inline}>
      {rating.average === null ? null : <AppText style={{ color: colors.accentDecor }} variant="caption">★</AppText>}
      <AppText variant="caption">{ratingText(rating)}</AppText>
    </View>
  );
}

/** Vendor listing. Image-forward when the vendor has a cover photo, compact otherwise. */
export function VendorCard({ vendor, width }: { vendor: VendorCardData; width?: number }) {
  const styles = useStyles();
  const cover = mediaUrl(vendor.coverUrl);
  const price = vendor.startingPrice ? `From ${formatMoney(vendor.startingPrice)}` : 'Price on request';
  return (
    <Card
      accessibilityHint="Opens the vendor profile"
      accessibilityLabel={`${vendor.displayName}, ${vendor.category.name} in ${vendor.city}, ${price}`}
      onPress={() => router.push({ pathname: '/vendor/[slug]', params: { slug: vendor.slug } })}
      style={width ? { width } : undefined}
      variant={cover ? 'flat' : 'outlined'}
    >
      {cover ? <AppImage decorative recyclingKey={vendor.id} source={{ uri: cover }} style={styles.cover} /> : null}
      <View style={styles.row}>
        {!cover ? <Avatar name={vendor.displayName} size={52} uri={mediaUrl(vendor.logoUrl)} /> : null}
        <View style={styles.info}>
          <View style={styles.titleRow}>
            <AppText numberOfLines={1} style={styles.flex} variant="heading">{vendor.displayName}</AppText>
            <Rating rating={vendor.rating} />
          </View>
          <AppText numberOfLines={1} tone="muted" variant="bodySmall">{vendor.category.name} · {vendor.city}</AppText>
          <AppText variant="bodySmall">{price}</AppText>
        </View>
      </View>
    </Card>
  );
}

export function EventCard({ event }: { event: EventView }) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Card accessibilityHint="Opens the event" accessibilityLabel={`${event.title}, ${statusLabel(event.status)}, ${formatDate(event.eventDate)}`} onPress={() => router.push({ pathname: '/event/[id]', params: { id: event.id } })}>
      <View style={styles.titleRow}>
        <AppText style={styles.flex} variant="heading">{event.title}</AppText>
        <Badge label={statusLabel(event.status)} tone={statusTone(event.status)} />
      </View>
      <View style={styles.inline}>
        <Icon color={colors.textMuted} name="calendar" size="sm" />
        <AppText tone="muted" variant="bodySmall">{formatDate(event.eventDate)} · {event.city}</AppText>
      </View>
      <AppText tone="muted" variant="caption">{event.eventType} · {event.counts.enquiries} enquir{event.counts.enquiries === 1 ? 'y' : 'ies'} · {event.counts.bookings} booking{event.counts.bookings === 1 ? '' : 's'}</AppText>
    </Card>
  );
}

export function BookingCard({ booking }: { booking: BookingView }) {
  const styles = useStyles();
  return (
    <Card accessibilityHint="Opens the booking" accessibilityLabel={`${booking.business.displayName}, ${statusLabel(booking.status)}, ${formatDate(booking.serviceDate)}`} onPress={() => router.push({ pathname: '/booking/[id]', params: { id: booking.id } })}>
      <View style={styles.row}>
        <Avatar name={booking.business.displayName} size={44} />
        <View style={styles.info}>
          <AppText numberOfLines={1} variant="heading">{booking.business.displayName}</AppText>
          <AppText numberOfLines={1} tone="muted" variant="bodySmall">{booking.event.title} · {formatDate(booking.serviceDate)}</AppText>
        </View>
      </View>
      <View style={styles.footerRow}>
        <Badge label={statusLabel(booking.status)} tone={statusTone(booking.status)} />
        <AppText variant="amount">{formatMoney(booking.total)}</AppText>
      </View>
    </Card>
  );
}

/** A quotation summary (from an enquiry's list or the Home "next steps"). */
export function QuotationCard({ id, vendor, total, status, caption }: { id: string; vendor?: string; total: { amountMinor: number; currency: string }; status: string; caption?: string }) {
  const styles = useStyles();
  return (
    <Card accessibilityHint="Opens the quotation" accessibilityLabel={`Quotation${vendor ? ` from ${vendor}` : ''}, ${formatMoney(total)}, ${statusLabel(status)}`} onPress={() => router.push({ pathname: '/quotation/[id]', params: { id } })}>
      <View style={styles.titleRow}>
        <View style={styles.flex}>
          {vendor ? <AppText numberOfLines={1} variant="heading">{vendor}</AppText> : null}
          {caption ? <AppText tone="muted" variant="caption">{caption}</AppText> : null}
        </View>
        <Badge label={statusLabel(status)} tone={statusTone(status)} />
      </View>
      <AppText variant="amountLarge">{formatMoney(total)}</AppText>
    </Card>
  );
}

const useStyles = createStyles((t) => ({
  cover: { aspectRatio: 4 / 3, borderRadius: t.radii.md, width: '100%' },
  row: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md },
  info: { flex: 1, gap: 2 },
  titleRow: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.sm, justifyContent: 'space-between' },
  footerRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: t.spacing.xs },
  inline: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  flex: { flex: 1 },
}));
