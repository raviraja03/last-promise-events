import { useState } from 'react';
import { Alert } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';

import { AppText, Badge, Button, Card, Notice, Screen, SectionHeader, TextField, TextLink } from '@lp/ui-native';

import { useEnquiry, useWithdrawEnquiry } from '@/features/enquiries/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatDate, formatMoney, formatTimestamp, statusLabel, statusTone } from '@/shared/format';
import { Detail } from '@/shared/ui/Detail';
import { QueryView } from '@/shared/ui/QueryView';

const OPEN = ['NEW', 'VIEWED', 'RESPONDED', 'QUOTED'];

export default function EnquiryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const enquiry = useEnquiry(id);
  const withdraw = useWithdrawEnquiry(id);
  const [withdrawing, setWithdrawing] = useState(false);
  const [reason, setReason] = useState('');

  return (
    <Screen align="top" edges={['bottom']} onRefresh={() => void enquiry.refetch()} refreshing={enquiry.isRefetching}>
      <QueryView query={enquiry}>
        {(q) => (
          <>
            <Stack.Screen options={{ title: q.reference }} />
            <Badge label={statusLabel(q.status)} tone={statusTone(q.status)} />
            <AppText accessibilityRole="header" variant="title">{q.business.displayName}</AppText>
            <TextLink label="View vendor profile" onPress={() => router.push({ pathname: '/vendor/[slug]', params: { slug: q.business.slug } })} />
            {q.status === 'DECLINED' && q.declinedReason ? <Notice message={`The vendor declined: ${q.declinedReason}`} /> : null}
            <Card>
              <Detail label="Event" value={q.event.title} />
              <Detail label="Date" value={formatDate(q.event.eventDate)} />
              <Detail label="City" value={q.event.city} />
              {q.service ? <Detail label="Service" value={q.service.title} /> : null}
              <Detail label="Sent" value={formatTimestamp(q.createdAt)} />
              <AppText tone="muted" variant="bodySmall">{q.message}</AppText>
            </Card>
            {q.conversationId ? <Button label="Open conversation" onPress={() => router.push({ pathname: '/chat/[id]', params: { id: q.conversationId!, title: q.business.displayName } })} /> : null}

            <SectionHeader eyebrow="From the vendor" title="Quotations" />
            {q.quotations.length ? q.quotations.map((quote) => (
              <Card key={quote.id} onPress={() => router.push({ pathname: '/quotation/[id]', params: { id: quote.id } })}>
                <Badge label={statusLabel(quote.status)} tone={statusTone(quote.status)} />
                <AppText variant="heading">{formatMoney(quote.total)}</AppText>
                <AppText tone="muted" variant="bodySmall">{quote.reference} · version {quote.version}</AppText>
              </Card>
            )) : <AppText tone="muted">No quotation yet. The vendor will reply in your conversation.</AppText>}

            {OPEN.includes(q.status) ? (withdrawing ? (
              <Card>
                <TextField label="Reason (optional)" multiline onChangeText={setReason} value={reason} />
                <Button disabled={withdraw.isPending} label={withdraw.isPending ? 'Withdrawing…' : 'Withdraw enquiry'} onPress={() => withdraw.mutate(reason.trim() || undefined, { onSuccess: () => setWithdrawing(false), onError: (e) => Alert.alert('Not withdrawn', errorMessage(e)) })} variant="secondary" />
                <TextLink accessibilityRole="button" label="Keep enquiry" onPress={() => setWithdrawing(false)} />
              </Card>
            ) : <TextLink accessibilityRole="button" label="Withdraw this enquiry" onPress={() => setWithdrawing(true)} />) : null}
          </>
        )}
      </QueryView>
    </Screen>
  );
}
