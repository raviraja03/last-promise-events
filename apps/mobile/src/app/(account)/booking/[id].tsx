import { useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AppText, Badge, Button, Card, Notice, Screen, SectionHeader, TextField, TextLink } from '@lp/ui-native';

import { useBooking, useCancelBooking } from '@/features/bookings/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatDate, formatMoney, formatTimestamp, statusLabel, statusTone } from '@/shared/format';
import { Detail } from '@/shared/ui/Detail';
import { QueryView } from '@/shared/ui/QueryView';
import { historyLabel } from '@/shared/journey';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function BookingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const booking = useBooking(id);
  const cancel = useCancelBooking(id);
  const [cancelling, setCancelling] = useState(false);
  useRefreshOnFocus(booking);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();

  function submitCancel() {
    if (reason.trim().length < 3) { setReasonError('Please give the vendor a reason.'); return; }
    cancel.mutate(reason.trim(), { onSuccess: () => setCancelling(false), onError: (e) => Alert.alert('Not cancelled', errorMessage(e)) });
  }

  return (
    <Screen align="top" edges={['bottom']} onRefresh={() => void booking.refetch()} refreshing={booking.isRefetching}>
      <QueryView query={booking}>
        {(b) => (
          <>
            <Badge label={statusLabel(b.status)} tone={statusTone(b.status)} />
            <AppText accessibilityRole="header" variant="title">{b.business.displayName}</AppText>
            <AppText tone="muted" variant="caption">Ref. {b.reference}</AppText>
            {b.status === 'PENDING_VENDOR_CONFIRMATION' ? <Notice message="Waiting for the vendor to confirm your date. We'll notify you as soon as they do." /> : null}
            {b.status === 'CONFIRMED' ? <Notice message="Your date is confirmed. Arrange payment and final details directly with the vendor." tone="success" /> : null}
            {b.status === 'COMPLETED' && b.canReview ? <Notice message="How did it go? Your review helps other families choose with confidence." /> : null}
            {b.cancelledReason ? <Notice message={`Reason: ${b.cancelledReason}`} /> : null}
            <Card>
              <Detail label="Event" value={b.event.title} />
              <Detail label="Date" value={formatDate(b.serviceDate)} />
              <Detail label="City" value={b.event.city} />
              <Detail label="Total" strong value={formatMoney(b.total)} />
            </Card>
            {b.conversationId ? <Button label="Message vendor" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: b.conversationId!, title: b.business.displayName } })} variant={b.canReview ? 'secondary' : 'primary'} /> : null}
            <TextLink label="View the accepted quotation" onPress={() => router.push({ pathname: '/quotation/[id]', params: { id: b.quotationId } })} />
            <TextLink label="View vendor profile and contact" onPress={() => router.push({ pathname: '/vendor/[slug]', params: { slug: b.business.slug } })} />
            {b.canReview ? <Button label="Write a review" onPress={() => router.push({ pathname: '/review/[bookingId]', params: { bookingId: b.id } })} /> : null}
            {b.review ? <Notice message={b.review.status === 'PUBLISHED' ? `Your ${b.review.rating}-star review is published.` : 'Thank you! Your review is waiting for moderation.'} tone="success" /> : null}

            <SectionHeader title="History" />
            <Card>
              {b.history.map((h, i) => (
                <AppText key={i} variant="bodySmall">{historyLabel(h.toStatus)} · <AppText tone="muted" variant="bodySmall">{formatTimestamp(h.createdAt)}</AppText>{h.reason ? `\nReason: ${h.reason}` : ''}</AppText>
              ))}
            </Card>

            {b.status === 'PENDING_VENDOR_CONFIRMATION' || b.status === 'CONFIRMED' ? (cancelling ? (
              <Card>
                <AppText variant="heading">Cancel this booking?</AppText>
                <AppText tone="muted" variant="bodySmall">The vendor is notified and your date is released. Any refund of advance payments is agreed directly with the vendor.</AppText>
                <TextField error={reasonError} label="Why are you cancelling?" multiline onChangeText={(t) => { setReason(t); setReasonError(undefined); }} value={reason} />
                <Button disabled={cancel.isPending} label={cancel.isPending ? 'Cancelling…' : 'Cancel booking'} onPress={submitCancel} variant="secondary" />
                <TextLink accessibilityRole="button" label="Keep booking" onPress={() => setCancelling(false)} />
              </Card>
            ) : <TextLink accessibilityRole="button" label="Cancel this booking" onPress={() => setCancelling(true)} />) : null}
          </>
        )}
      </QueryView>
    </Screen>
  );
}
