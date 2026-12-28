import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import type { BookingView } from '@lp/contracts';
import { AppText, Badge, Card, createStyles, EmptyState, PageHeader, Screen, Tabs } from '@lp/ui-native';

import { useBookings } from '@/features/bookings/api';
import { formatDate, formatMoney, statusLabel, statusTone } from '@/shared/format';
import { PagedList } from '@/shared/ui/PagedList';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

function BookingCard({ booking }: { booking: BookingView }) {
  const styles = useStyles();
  return (
    <Card accessibilityHint="Opens the booking" accessibilityLabel={`${booking.event.title}, ${booking.consumer.firstName}, ${formatDate(booking.serviceDate)}, ${statusLabel(booking.status)}`} onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: booking.id } })}>
      <AppText tone="accent" variant="eyebrow">{formatDate(booking.serviceDate)}</AppText>
      <AppText numberOfLines={1} variant="heading">{booking.event.title}</AppText>
      <AppText tone="muted" variant="bodySmall">{booking.consumer.firstName} · {booking.event.city}</AppText>
      <View style={styles.row}>
        <Badge label={statusLabel(booking.status)} tone={statusTone(booking.status)} />
        <AppText variant="amount">{formatMoney(booking.total)}</AppText>
      </View>
    </Card>
  );
}

export function BookingsScreen() {
  const [filter, setFilter] = useState<'active' | 'all'>('active');
  const bookings = useBookings(filter);
  useRefreshOnFocus(bookings);
  return (
    <Screen edges={['top']} onRefresh={() => void bookings.refetch()} refreshing={bookings.isRefetching && !bookings.isFetchingNextPage}>
      <PageHeader eyebrow="Schedule" title="Bookings" />
      <Tabs onChange={setFilter} options={[{ value: 'active', label: 'Active' }, { value: 'all', label: 'All' }]} value={filter} />
      <PagedList
        empty={<EmptyState description="When a customer accepts your quotation, the booking appears here for you to confirm." icon="calendar" title={filter === 'active' ? 'No active bookings' : 'No bookings yet'} />}
        loadingLabel="Loading bookings"
        query={bookings}
        renderItem={(booking) => <BookingCard booking={booking} />}
      />
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  row: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: t.spacing.xs },
}));
