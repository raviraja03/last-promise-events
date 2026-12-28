import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { AppText, Badge, Button, Card, createStyles, Detail, Divider, ListRow, Notice, Screen, useToast } from '@lp/ui-native';

import { useCan } from '@/features/business/api';
import { useLead } from '@/features/leads/api';
import { useQuotation, useQuotationAction } from '@/features/quotations/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatDate, formatMoney, statusLabel, statusTone } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

const OPEN_LEAD = ['NEW', 'VIEWED', 'RESPONDED', 'QUOTED'];

export function QuotationScreen() {
  const styles = useStyles();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const quotation = useQuotation(id);
  const q = quotation.data;
  const lead = useLead(q?.enquiryId ?? '');
  const send = useQuotationAction(id, 'send');
  const withdraw = useQuotationAction(id, 'withdraw');
  const canSend = useCan('quotations.send');
  useRefreshOnFocus(quotation);
  const leadOpen = Boolean(lead.data && OPEN_LEAD.includes(lead.data.status));
  // One draft at a time: revising is offered only when no newer draft is waiting.
  const canRevise = canSend && leadOpen && q?.status !== 'DRAFT' && !lead.data?.quotations.some((x) => x.status === 'DRAFT');

  function confirmSend() {
    if (!q) return;
    Alert.alert('Send this quotation?', `The customer will see the full quotation for ${formatMoney(q.total)}. It cannot be edited after sending, but you can send a new version.`, [
      { text: 'Not yet', style: 'cancel' },
      { text: 'Send', onPress: () => send.mutate(undefined, { onSuccess: () => toast.show('Quotation sent'), onError: (e) => toast.show(errorMessage(e), 'error') }) },
    ]);
  }

  function confirmWithdraw() {
    const draft = q?.status === 'DRAFT';
    Alert.alert(draft ? 'Discard this draft?' : 'Withdraw this quotation?', draft ? 'The customer never saw it.' : 'The customer can no longer accept it.', [
      { text: 'Keep it', style: 'cancel' },
      { text: draft ? 'Discard' : 'Withdraw', style: 'destructive', onPress: () => withdraw.mutate(undefined, { onSuccess: () => toast.show(draft ? 'Draft discarded' : 'Quotation withdrawn', 'info'), onError: (e) => toast.show(errorMessage(e), 'error') }) },
    ]);
  }

  const footer = !q ? undefined
    : q.status === 'DRAFT' && canSend && leadOpen ? (
      <View style={styles.actions}>
        <Button fullWidth={false} label="Edit" onPress={() => router.push({ pathname: '/quotations/edit/[id]', params: { id: q.id } })} style={styles.flex} variant="secondary" />
        <Button fullWidth={false} label="Send" loading={send.isPending} onPress={confirmSend} style={styles.flex2} />
      </View>
    )
    : q.bookingId ? <Button label="View booking" onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: q.bookingId! } })} />
    : canRevise ? <Button label="Create a new version" onPress={() => router.push({ pathname: '/quotations/new', params: { leadId: q.enquiryId, reviseId: q.id } })} variant="secondary" />
    : undefined;

  return (
    <Screen edges={['bottom']} footer={footer} onRefresh={() => void quotation.refetch()} refreshing={quotation.isRefetching}>
      <QueryView loadingLabel="Loading quotation" query={quotation}>
        {(q) => (
          <>
            <View style={styles.head}>
              <Badge label={statusLabel(q.status)} tone={statusTone(q.status)} />
              <AppText accessibilityRole="header" variant="title">{q.event.title}</AppText>
              <AppText tone="muted" variant="bodySmall">{lead.data ? `For ${lead.data.consumer.firstName} · ` : ''}{formatDate(q.event.eventDate)}</AppText>
            </View>
            <Card>
              <AppText tone="muted" variant="eyebrow">Total</AppText>
              <AppText variant="amountLarge">{formatMoney(q.total)}</AppText>
              <AppText tone="muted" variant="caption">{q.validUntil ? `Valid until ${formatDate(q.validUntil)} · ` : ''}Version {q.version} · Ref. {q.reference}</AppText>
            </Card>

            {q.status === 'DRAFT' ? <Notice message="Check the items and total, then send it to the customer." title="Not sent yet" tone="warning" /> : null}
            {q.status === 'SENT' ? <Notice message="We'll notify you when the customer accepts or declines." /> : null}
            {q.status === 'EXPIRED' ? <Notice message="The customer can no longer accept it. Send a new version to continue." tone="warning" /> : null}
            {q.status === 'DECLINED' ? <Notice message="Message the customer to find out what would work, or send a new version." title="Declined by the customer" /> : null}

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
            {canSend && (q.status === 'DRAFT' || q.status === 'SENT') ? <ListRow destructive icon="close" onPress={confirmWithdraw} title={q.status === 'DRAFT' ? 'Discard this draft' : 'Withdraw this quotation'} /> : null}
          </>
        )}
      </QueryView>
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
