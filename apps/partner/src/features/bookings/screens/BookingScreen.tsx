import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AppText, Badge, Button, Card, createStyles, Detail, Divider, ListRow, Notice, Screen, SectionHeader, StatusTimeline, todayIso, useToast } from '@lp/ui-native';

import { useBooking, useBookingAction } from '@/features/bookings/api';
import { useCan } from '@/features/business/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatDate, formatMoney, formatTimestamp, statusLabel, statusTone } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';
import { ReasonSheet } from '@/shared/ui/ReasonSheet';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

const HISTORY: Record<string, string> = {
  PENDING_VENDOR_CONFIRMATION: 'Customer accepted the quotation',
  CONFIRMED: 'You confirmed the booking',
  COMPLETED: 'Marked as completed',
  CANCELLED_BY_CONSUMER: 'Customer cancelled the booking',
  CANCELLED_BY_VENDOR: 'You cancelled the booking',
};

export function BookingScreen() {
  const styles = useStyles();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = useBooking(id);
  const act = useBookingAction(id);
  const canManage = useCan('bookings.manage');
  const [stopping, setStopping] = useState(false);
  useRefreshOnFocus(booking);

  const b = booking.data;
  const pending = b?.status === 'PENDING_VENDOR_CONFIRMATION';
  const completable = b?.status === 'CONFIRMED' && (!b.serviceDate || b.serviceDate <= todayIso());
  const run = (action: 'confirm' | 'complete', done: string) => act.mutate({ action }, { onSuccess: () => toast.show(done), onError: (e) => toast.show(errorMessage(e), 'error') });
  const openChat = () => b?.conversationId && router.push({ pathname: '/inbox/[conversationId]', params: { conversationId: b.conversationId, title: b.consumer.firstName } });

  function confirmComplete() {
    Alert.alert('Mark as completed?', 'The customer will be invited to leave a review. This cannot be undone.', [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Completed', onPress: () => run('complete', 'Booking completed') },
    ]);
  }

  const footer = !b ? undefined
    : pending && canManage ? (
      <View style={styles.actions}>
        <Button fullWidth={false} label="Decline" onPress={() => setStopping(true)} style={styles.flex} variant="secondary" />
        <Button fullWidth={false} label="Confirm booking" loading={act.isPending} onPress={() => run('confirm', 'Booking confirmed')} style={styles.flex2} />
      </View>
    )
    : completable && canManage ? <Button label="Mark as completed" loading={act.isPending} onPress={confirmComplete} />
    : b.conversationId ? <Button icon="chat" label="Message customer" onPress={openChat} />
    : undefined;

  return (
    <Screen edges={['bottom']} footer={footer} onRefresh={() => void booking.refetch()} refreshing={booking.isRefetching}>
      <QueryView loadingLabel="Loading booking" query={booking}>
        {(b) => (
          <>
            <View style={styles.head}>
              <Badge label={statusLabel(b.status)} tone={statusTone(b.status)} />
              <AppText accessibilityRole="header" variant="title">{b.event.title}</AppText>
              <AppText tone="muted" variant="caption">{b.consumer.firstName} · Ref. {b.reference}</AppText>
            </View>
            {b.status === 'PENDING_VENDOR_CONFIRMATION' ? <Notice message="The customer accepted your quotation. Check your schedule, then confirm the date." title="Waiting for you" tone="warning" /> : null}
            {b.status === 'CONFIRMED' ? <Notice message="Arrange payment and final details directly with the customer." title="Date confirmed" tone="success" /> : null}
            {b.cancelledReason ? <Notice message={`Reason: ${b.cancelledReason}`} title="Cancelled" tone="error" /> : null}
            {b.review?.status === 'PUBLISHED' ? <Notice message={`The customer left a ${b.review.rating}-star review.`} tone="success" /> : null}

            <Card>
              <Detail label="Date" value={formatDate(b.serviceDate)} />
              <Detail label="City" value={b.event.city} />
              <Detail label="Customer" value={b.consumer.firstName} />
              <Divider spacing={4} />
              <Detail label="Total" strong value={formatMoney(b.total)} />
            </Card>

            <View>
              <ListRow icon="document" onPress={() => router.push({ pathname: '/quotations/[id]', params: { id: b.quotationId } })} title="Accepted quotation" />
              {b.conversationId ? <><Divider inset={40} /><ListRow icon="chat" onPress={openChat} title="Message customer" /></> : null}
            </View>

            <SectionHeader title="History" />
            <StatusTimeline current={b.history.length} steps={b.history.map((h) => ({ label: HISTORY[h.toStatus] ?? statusLabel(h.toStatus), meta: formatTimestamp(h.createdAt), detail: h.reason ? `Reason: ${h.reason}` : undefined }))} />

            {b.status === 'CONFIRMED' && canManage ? <ListRow destructive icon="close" onPress={() => setStopping(true)} title="Cancel this booking" /> : null}
          </>
        )}
      </QueryView>
      <ReasonSheet
        actionLabel={pending ? 'Decline booking' : 'Cancel booking'}
        description="The customer sees your reason and the date is released. LAST PROMISE is also told."
        onClose={() => setStopping(false)}
        onSubmit={async (reason) => { await act.mutateAsync({ action: pending ? 'decline' : 'cancel', reason }); toast.show(pending ? 'Booking declined' : 'Booking cancelled', 'info'); }}
        title={pending ? 'Decline this booking?' : 'Cancel this booking?'}
        visible={stopping}
      />
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  head: { gap: t.spacing.xs },
  actions: { flexDirection: 'row', gap: t.spacing.sm, width: '100%' },
  flex: { flex: 1 },
  flex2: { flex: 2 },
}));
