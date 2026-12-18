import { useState } from 'react';
import { Alert } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AppText, Badge, Button, Card, Notice, Screen, SectionHeader, TextField, TextLink } from '@lp/ui-native';

import { useQuotation, useRespondToQuotation } from '@/features/enquiries/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatDate, formatMoney, statusLabel, statusTone } from '@/shared/format';
import { Detail } from '@/shared/ui/Detail';
import { QueryView } from '@/shared/ui/QueryView';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function QuotationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const quotation = useQuotation(id);
  const { accept, decline } = useRespondToQuotation(id);
  const [declining, setDeclining] = useState(false);
  useRefreshOnFocus(quotation);
  const [reason, setReason] = useState('');

  function confirmAccept(total: string, vendor: string) {
    Alert.alert('Accept this quotation?', `${vendor} will be asked to confirm your booking for ${total}. Payment is arranged directly with the vendor.`, [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Accept', onPress: () => accept.mutate(undefined, { onSuccess: (booking) => router.replace({ pathname: '/booking/[id]', params: { id: booking.id } }), onError: (e) => Alert.alert('Not accepted', errorMessage(e)) }) },
    ]);
  }

  return (
    <Screen align="top" edges={['bottom']} onRefresh={() => void quotation.refetch()} refreshing={quotation.isRefetching}>
      <QueryView query={quotation}>
        {(q) => (
          <>
            <Badge label={statusLabel(q.status)} tone={statusTone(q.status)} />
            <AppText accessibilityRole="header" variant="title">{q.business.displayName}</AppText>
            <AppText tone="muted" variant="bodySmall">For {q.event.title} · {formatDate(q.event.eventDate)}</AppText>
            <AppText tone="muted" variant="caption">Version {q.version} · Ref. {q.reference}</AppText>

            <SectionHeader title="Items" />
            <Card>
              {q.items.map((item) => <Detail key={item.id} label={`${item.description}${item.quantity !== 1 ? ` × ${item.quantity}` : ''}`} value={formatMoney(item.lineTotal)} />)}
            </Card>
            <Card>
              <Detail label="Subtotal" value={formatMoney(q.subtotal)} />
              {q.discount.amountMinor ? <Detail label="Discount" value={`− ${formatMoney(q.discount)}`} /> : null}
              {q.tax.amountMinor ? <Detail label={q.taxNote ? `Tax (${q.taxNote})` : 'Tax'} value={formatMoney(q.tax)} /> : null}
              <Detail label="Total" strong value={formatMoney(q.total)} />
            </Card>
            {q.validUntil ? <AppText tone="muted" variant="bodySmall">Valid until {formatDate(q.validUntil)}</AppText> : null}
            {q.terms ? <Card><AppText tone="accent" variant="eyebrow">TERMS</AppText><AppText variant="bodySmall">{q.terms}</AppText></Card> : null}

            {q.status === 'EXPIRED' ? <Notice message="This quotation has expired. Message the vendor to ask for an updated one." /> : null}
            {q.status === 'SUPERSEDED' ? <Notice message="The vendor sent a newer version of this quotation." /> : null}
            {q.bookingId ? <Button label="View booking" onPress={() => router.push({ pathname: '/booking/[id]', params: { id: q.bookingId! } })} /> : null}
            {q.status === 'SENT' ? (
              declining ? (
                <Card>
                  <TextField label="Reason (optional, shared with the vendor)" multiline onChangeText={setReason} value={reason} />
                  <Button disabled={decline.isPending} label="Decline quotation" onPress={() => decline.mutate(reason.trim() || undefined, { onSuccess: () => setDeclining(false), onError: (e) => Alert.alert('Not declined', errorMessage(e)) })} variant="secondary" />
                  <TextLink accessibilityRole="button" label="Back" onPress={() => setDeclining(false)} />
                </Card>
              ) : (
                <>
                  <Notice message="Accepting sends a booking request to the vendor, who then confirms your date. No payment is taken in the app; you arrange it directly with the vendor." />
                  <Button disabled={accept.isPending} label={accept.isPending ? 'Accepting…' : 'Accept quotation'} onPress={() => confirmAccept(formatMoney(q.total), q.business.displayName)} />
                  <TextLink accessibilityRole="button" label="Decline" onPress={() => setDeclining(true)} />
                </>
              )
            ) : null}
          </>
        )}
      </QueryView>
    </Screen>
  );
}
