import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { spacing } from '@lp/brand';
import { AppText, Badge, Button, Card, Notice, Screen, SectionHeader, TextField, TextLink } from '@lp/ui-native';

import { useEnquiry, useWithdrawEnquiry } from '@/features/enquiries/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatDate, formatMoney, formatTimestamp, statusLabel, statusTone } from '@/shared/format';
import { JOURNEY, journeyStep } from '@/shared/journey';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';
import { Detail } from '@/shared/ui/Detail';
import { QueryView } from '@/shared/ui/QueryView';
import { Steps } from '@/shared/ui/Steps';
import type { BookingStatus } from '@lp/contracts';

const OPEN = ['NEW', 'VIEWED', 'RESPONDED', 'QUOTED'];

export default function EnquiryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const enquiry = useEnquiry(id);
  const withdraw = useWithdrawEnquiry(id);
  const [withdrawing, setWithdrawing] = useState(false);
  const [reason, setReason] = useState('');
  useRefreshOnFocus(enquiry);

  return (
    <Screen align="top" edges={['bottom']} onRefresh={() => void enquiry.refetch()} refreshing={enquiry.isRefetching}>
      <QueryView query={enquiry}>
        {(q) => {
          const pending = q.quotations.find((quote) => quote.status === 'SENT');
          const step = journeyStep(q, q.booking?.status as BookingStatus | undefined);
          const openChat = () => q.conversationId && router.push({ pathname: '/chat/[id]', params: { id: q.conversationId, title: q.business.displayName, enquiryId: q.id } });
          return (
            <>
              <View style={styles.titleBlock}>
                <Badge label={statusLabel(q.booking?.status ?? q.status)} tone={statusTone(q.booking?.status ?? q.status)} />
                <AppText accessibilityRole="header" variant="title">{q.business.displayName}</AppText>
                <AppText tone="muted" variant="caption">Ref. {q.reference} · sent {formatTimestamp(q.createdAt)}</AppText>
              </View>

              {q.status === 'DECLINED' ? <Notice message={`The vendor is unable to take this enquiry.${q.declinedReason ? ` Reason: ${q.declinedReason}` : ''} You can contact other vendors for this event.`} /> : null}
              {q.status === 'WITHDRAWN' ? <Notice message="You withdrew this enquiry." /> : null}
              {q.status === 'CLOSED' ? <Notice message="This enquiry is closed." /> : null}

              {/* The single most useful next action. */}
              {pending ? <Button label={`Review quotation · ${formatMoney(pending.total)}`} onPress={() => router.push({ pathname: '/quotation/[id]', params: { id: pending.id } })} />
                : q.booking ? <Button label="View booking" onPress={() => router.push({ pathname: '/booking/[id]', params: { id: q.booking!.id } })} />
                : null}
              {q.conversationId ? <Button label="Message vendor" onPress={openChat} variant={pending || q.booking ? 'secondary' : 'primary'} /> : null}

              {step >= 0 ? (
                <>
                  <SectionHeader eyebrow="Progress" title="What happens next" />
                  <Card><Steps current={step} steps={JOURNEY} /></Card>
                </>
              ) : null}

              <SectionHeader eyebrow="Your request" title="Details" />
              <Card>
                <Detail label="Event" value={q.event.title} />
                <Detail label="Date" value={formatDate(q.event.eventDate)} />
                <Detail label="City" value={q.event.city} />
                {q.service ? <Detail label="Service" value={q.service.title} /> : null}
                <AppText tone="muted" variant="bodySmall">“{q.message}”</AppText>
              </Card>
              <TextLink label="View vendor profile" onPress={() => router.push({ pathname: '/vendor/[slug]', params: { slug: q.business.slug } })} />

              {q.quotations.length ? (
                <>
                  <SectionHeader eyebrow="From the vendor" title="Quotations" />
                  {q.quotations.map((quote) => (
                    <Card key={quote.id} onPress={() => router.push({ pathname: '/quotation/[id]', params: { id: quote.id } })}>
                      <Badge label={statusLabel(quote.status)} tone={statusTone(quote.status)} />
                      <AppText variant="heading">{formatMoney(quote.total)}</AppText>
                      <AppText tone="muted" variant="caption">Version {quote.version} · Ref. {quote.reference}</AppText>
                    </Card>
                  ))}
                </>
              ) : null}

              {OPEN.includes(q.status) ? (withdrawing ? (
                <Card>
                  <AppText variant="heading">Withdraw this enquiry?</AppText>
                  <AppText tone="muted" variant="bodySmall">The vendor is told you no longer need them. Any quotation is cancelled.</AppText>
                  <TextField label="Reason (optional)" multiline onChangeText={setReason} value={reason} />
                  <Button disabled={withdraw.isPending} label={withdraw.isPending ? 'Withdrawing…' : 'Withdraw enquiry'} onPress={() => withdraw.mutate(reason.trim() || undefined, { onSuccess: () => setWithdrawing(false), onError: (e) => Alert.alert('Not withdrawn', errorMessage(e)) })} variant="secondary" />
                  <TextLink accessibilityRole="button" label="Keep enquiry" onPress={() => setWithdrawing(false)} />
                </Card>
              ) : <TextLink accessibilityRole="button" label="Withdraw this enquiry" onPress={() => setWithdrawing(true)} />) : null}
            </>
          );
        }}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  titleBlock: { gap: spacing.sm },
});
