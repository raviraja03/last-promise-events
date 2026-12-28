import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AppText, Badge, BottomSheet, Button, Card, createStyles, Divider, ListRow, Notice, Screen, SectionHeader, StatusTimeline, TextField, useToast } from '@lp/ui-native';

import { useBooking, useCancelBooking } from '@/features/bookings/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatDate, formatMoney, formatTimestamp, statusLabel, statusTone } from '@/shared/format';
import { historyLabel } from '@/shared/journey';
import { Detail } from '@/shared/ui/Detail';
import { QueryView } from '@/shared/ui/QueryView';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function BookingScreen() {
  const styles = useStyles();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = useBooking(id);
  const cancel = useCancelBooking(id);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  useRefreshOnFocus(booking);
  const b = booking.data;

  function submitCancel() {
    if (reason.trim().length < 3) { setReasonError('Please give the vendor a reason.'); return; }
    cancel.mutate(reason.trim(), {
      onSuccess: () => { setCancelling(false); toast.show('Booking cancelled. The vendor has been told.', 'info'); },
      onError: (e) => Alert.alert('Not cancelled', errorMessage(e)),
    });
  }

  const footer = b?.canReview
    ? <Button label="Write a review" onPress={() => router.push({ pathname: '/review/[bookingId]', params: { bookingId: b.id } })} />
    : b?.conversationId ? <Button icon="chat" label="Message vendor" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: b.conversationId!, title: b.business.displayName } })} /> : undefined;

  return (
    <Screen edges={['bottom']} footer={footer} onRefresh={() => void booking.refetch()} refreshing={booking.isRefetching}>
      <QueryView loadingLabel="Loading booking" query={booking}>
        {(b) => (
          <>
            <View style={styles.head}>
              <Badge label={statusLabel(b.status)} tone={statusTone(b.status)} />
              <AppText accessibilityRole="header" variant="title">{b.business.displayName}</AppText>
              <AppText tone="muted" variant="caption">Ref. {b.reference}</AppText>
            </View>
            {b.status === 'PENDING_VENDOR_CONFIRMATION' ? <Notice message="Waiting for the vendor to confirm your date. We'll notify you as soon as they do." title="Request sent" tone="warning" /> : null}
            {b.status === 'CONFIRMED' ? <Notice message="Arrange payment and final details directly with the vendor." title="Your date is confirmed" tone="success" /> : null}
            {b.status === 'COMPLETED' && b.canReview ? <Notice message="Your review helps other families choose with confidence." title="How did it go?" /> : null}
            {b.cancelledReason ? <Notice message={`Reason: ${b.cancelledReason}`} title="Cancelled" tone="error" /> : null}
            {b.review ? <Notice message={b.review.status === 'PUBLISHED' ? `Your ${b.review.rating}-star review is published.` : 'Thank you! Your review is waiting for moderation.'} tone="success" /> : null}

            <Card>
              <Detail label="Event" value={b.event.title} />
              <Detail label="Date" value={formatDate(b.serviceDate)} />
              <Detail label="City" value={b.event.city} />
              <Divider spacing={4} />
              <Detail label="Total" strong value={formatMoney(b.total)} />
            </Card>

            <View>
              <ListRow icon="document" onPress={() => router.push({ pathname: '/quotation/[id]', params: { id: b.quotationId } })} title="Accepted quotation" />
              <Divider inset={40} />
              <ListRow icon="person" onPress={() => router.push({ pathname: '/vendor/[slug]', params: { slug: b.business.slug } })} subtitle="Profile, services and contact" title="Vendor" />
              {b.canReview && b.conversationId ? (
                <>
                  <Divider inset={40} />
                  <ListRow icon="chat" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: b.conversationId!, title: b.business.displayName } })} title="Message vendor" />
                </>
              ) : null}
            </View>

            <SectionHeader title="History" />
            <StatusTimeline current={b.history.length} steps={b.history.map((h) => ({ label: historyLabel(h.toStatus), meta: formatTimestamp(h.createdAt), detail: h.reason ? `Reason: ${h.reason}` : undefined }))} />

            {b.status === 'PENDING_VENDOR_CONFIRMATION' || b.status === 'CONFIRMED' ? (
              <ListRow destructive icon="close" onPress={() => setCancelling(true)} title="Cancel this booking" />
            ) : null}
          </>
        )}
      </QueryView>
      <BottomSheet
        footer={<Button label="Cancel booking" loading={cancel.isPending} onPress={submitCancel} variant="danger" />}
        onClose={() => setCancelling(false)}
        title="Cancel this booking?"
        visible={cancelling}
      >
        <AppText tone="muted" variant="bodySmall">The vendor is notified and your date is released. Any refund of advance payments is agreed directly with the vendor.</AppText>
        <TextField error={reasonError} label="Why are you cancelling?" multiline onChangeText={(t) => { setReason(t); setReasonError(undefined); }} value={reason} />
      </BottomSheet>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({ head: { gap: t.spacing.xs } }));
