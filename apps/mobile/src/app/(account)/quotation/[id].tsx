import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AppText, Badge, BottomSheet, Button, Card, createStyles, Divider, Notice, Screen, TextField, useToast } from '@lp/ui-native';

import { useQuotation, useRespondToQuotation } from '@/features/enquiries/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatDate, formatMoney, statusLabel, statusTone } from '@/shared/format';
import { Detail } from '@/shared/ui/Detail';
import { QueryView } from '@/shared/ui/QueryView';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function QuotationScreen() {
  const styles = useStyles();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const quotation = useQuotation(id);
  const { accept, decline } = useRespondToQuotation(id);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  useRefreshOnFocus(quotation);
  const q = quotation.data;

  function confirmAccept() {
    if (!q) return;
    Alert.alert('Accept this quotation?', `${q.business.displayName} will be asked to confirm your booking for ${formatMoney(q.total)}. Payment is arranged directly with the vendor.`, [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Accept', onPress: () => accept.mutate(undefined, {
        onSuccess: (booking) => { toast.show('Accepted. The vendor will confirm your date.'); router.replace({ pathname: '/booking/[id]', params: { id: booking.id } }); },
        onError: (e) => toast.show(errorMessage(e), 'error'),
      }) },
    ]);
  }

  function submitDecline() {
    decline.mutate(reason.trim() || undefined, {
      onSuccess: () => { setDeclining(false); toast.show('Quotation declined', 'info'); },
      onError: (e) => Alert.alert('Not declined', errorMessage(e)),
    });
  }

  const footer = q?.status === 'SENT' ? (
    <View style={styles.actions}>
      <Button fullWidth={false} label="Decline" onPress={() => setDeclining(true)} style={styles.flex} variant="secondary" />
      <Button fullWidth={false} label="Accept" loading={accept.isPending} onPress={confirmAccept} style={styles.flex2} />
    </View>
  ) : q?.bookingId ? <Button label="View booking" onPress={() => router.push({ pathname: '/booking/[id]', params: { id: q.bookingId! } })} /> : undefined;

  return (
    <Screen edges={['bottom']} footer={footer} onRefresh={() => void quotation.refetch()} refreshing={quotation.isRefetching}>
      <QueryView loadingLabel="Loading quotation" query={quotation}>
        {(q) => (
          <>
            <View style={styles.head}>
              <Badge label={statusLabel(q.status)} tone={statusTone(q.status)} />
              <AppText accessibilityRole="header" variant="title">{q.business.displayName}</AppText>
              <AppText tone="muted" variant="bodySmall">For {q.event.title} · {formatDate(q.event.eventDate)}</AppText>
            </View>

            <Card>
              <AppText tone="muted" variant="eyebrow">Total</AppText>
              <AppText variant="amountLarge">{formatMoney(q.total)}</AppText>
              <AppText tone="muted" variant="caption">{q.validUntil ? `Valid until ${formatDate(q.validUntil)} · ` : ''}Version {q.version} · Ref. {q.reference}</AppText>
            </Card>

            {q.status === 'SENT' ? <Notice message="Accepting sends a booking request; the vendor then confirms your date. No payment is taken in the app." /> : null}
            {q.status === 'EXPIRED' ? <Notice message="This quotation has expired. Message the vendor to ask for an updated one." tone="warning" /> : null}
            {q.status === 'SUPERSEDED' ? <Notice message="The vendor sent a newer version of this quotation." tone="warning" /> : null}

            <AppText accessibilityRole="header" tone="accent" variant="eyebrow">Items</AppText>
            <View>
              {q.items.map((item, i) => (
                <View key={item.id}>
                  {i > 0 ? <Divider /> : null}
                  <View style={styles.line}>
                    <AppText style={styles.flex} variant="bodySmall">{item.description}{item.quantity !== 1 ? ` × ${item.quantity}` : ''}</AppText>
                    <AppText variant="amount">{formatMoney(item.lineTotal)}</AppText>
                  </View>
                </View>
              ))}
            </View>
            <Card variant="sunken">
              <Detail label="Subtotal" value={formatMoney(q.subtotal)} />
              {q.discount.amountMinor ? <Detail label="Discount" value={`− ${formatMoney(q.discount)}`} /> : null}
              {q.tax.amountMinor ? <Detail label={q.taxNote ? `Tax (${q.taxNote})` : 'Tax'} value={formatMoney(q.tax)} /> : null}
              <Divider spacing={4} />
              <Detail label="Total" strong value={formatMoney(q.total)} />
            </Card>
            {q.terms ? (
              <>
                <AppText accessibilityRole="header" tone="accent" variant="eyebrow">Terms</AppText>
                <AppText variant="bodySmall">{q.terms}</AppText>
              </>
            ) : null}
          </>
        )}
      </QueryView>
      <BottomSheet
        footer={<Button label="Decline quotation" loading={decline.isPending} onPress={submitDecline} variant="danger" />}
        onClose={() => setDeclining(false)}
        title="Decline quotation?"
        visible={declining}
      >
        <AppText tone="muted" variant="bodySmall">The vendor is told you have declined. You can still message them, and they may send a new version.</AppText>
        <TextField label="Reason" multiline onChangeText={setReason} optional placeholder="For example: over our budget" value={reason} />
      </BottomSheet>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  head: { gap: t.spacing.xs },
  actions: { flexDirection: 'row', gap: t.spacing.sm, width: '100%' },
  flex: { flex: 1 },
  flex2: { flex: 2 },
  line: { alignItems: 'baseline', flexDirection: 'row', gap: t.spacing.md, paddingVertical: 12 },
}));
