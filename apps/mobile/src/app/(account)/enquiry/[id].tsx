import { useState } from 'react';
import { Alert, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import type { BookingStatus } from '@lp/contracts';
import { AppText, Avatar, Badge, BottomSheet, Button, Card, createStyles, Divider, ListRow, Notice, Screen, SectionHeader, StatusTimeline, TextField, useToast } from '@lp/ui-native';

import { useEnquiry, useWithdrawEnquiry } from '@/features/enquiries/api';
import { errorMessage, mediaUrl } from '@/shared/api/apiClient';
import { formatDate, formatMoney, formatTimestamp, statusLabel, statusTone } from '@/shared/format';
import { JOURNEY, journeyStep } from '@/shared/journey';
import { QuotationCard } from '@/shared/ui/cards';
import { Detail } from '@/shared/ui/Detail';
import { QueryView } from '@/shared/ui/QueryView';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

const OPEN = ['NEW', 'VIEWED', 'RESPONDED', 'QUOTED'];

export default function EnquiryScreen() {
  const styles = useStyles();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const enquiry = useEnquiry(id);
  const withdraw = useWithdrawEnquiry(id);
  const [withdrawing, setWithdrawing] = useState(false);
  const [reason, setReason] = useState('');
  useRefreshOnFocus(enquiry);
  const q = enquiry.data;
  const pending = q?.quotations.find((quote) => quote.status === 'SENT');
  const openChat = () => q?.conversationId && router.push({ pathname: '/chat/[id]', params: { id: q.conversationId, title: q.business.displayName, enquiryId: q.id } });

  // The single most useful next action, pinned at the bottom.
  const footer = !q ? undefined
    : pending ? <Button label={`Review quotation · ${formatMoney(pending.total)}`} onPress={() => router.push({ pathname: '/quotation/[id]', params: { id: pending.id } })} />
    : q.booking ? <Button label="View booking" onPress={() => router.push({ pathname: '/booking/[id]', params: { id: q.booking!.id } })} />
    : q.conversationId ? <Button icon="chat" label="Message vendor" onPress={openChat} />
    : undefined;

  return (
    <Screen edges={['bottom']} footer={footer} onRefresh={() => void enquiry.refetch()} refreshing={enquiry.isRefetching}>
      <QueryView loadingLabel="Loading enquiry" query={enquiry}>
        {(q) => {
          const status = q.booking?.status ?? q.status;
          const step = journeyStep(q, q.booking?.status as BookingStatus | undefined);
          return (
            <>
              <View style={styles.head}>
                <Avatar name={q.business.displayName} size={56} uri={mediaUrl(q.business.logoUrl)} />
                <View style={styles.flex}>
                  <Badge label={statusLabel(status)} tone={statusTone(status)} />
                  <AppText accessibilityRole="header" variant="headline">{q.business.displayName}</AppText>
                  <AppText tone="muted" variant="caption">Sent {formatTimestamp(q.createdAt)} · Ref. {q.reference}</AppText>
                </View>
              </View>

              {q.status === 'DECLINED' ? <Notice message={`${q.declinedReason ? `Reason: ${q.declinedReason}. ` : ''}You can contact other vendors for this event.`} title="The vendor can't take this enquiry" tone="error" /> : null}
              {q.status === 'WITHDRAWN' ? <Notice message="You withdrew this enquiry." /> : null}
              {q.status === 'CLOSED' ? <Notice message="This enquiry is closed." /> : null}

              {step >= 0 ? (
                <>
                  <SectionHeader eyebrow="Progress" title="What happens next" />
                  <Card><StatusTimeline current={step} steps={JOURNEY} /></Card>
                </>
              ) : null}

              {q.quotations.length ? (
                <>
                  <SectionHeader eyebrow="From the vendor" title="Quotations" />
                  {q.quotations.map((quote) => <QuotationCard caption={`Version ${quote.version} · Ref. ${quote.reference}`} id={quote.id} key={quote.id} status={quote.status} total={quote.total} />)}
                </>
              ) : null}

              <SectionHeader eyebrow="Your request" title="Details" />
              <Card>
                <Detail label="Event" value={q.event.title} />
                <Detail label="Date" value={formatDate(q.event.eventDate)} />
                <Detail label="City" value={q.event.city} />
                {q.service ? <Detail label="Service" value={q.service.title} /> : null}
                <Divider spacing={4} />
                <AppText tone="muted" variant="bodySmall">“{q.message}”</AppText>
              </Card>

              <View>
                {q.conversationId && (pending || q.booking) ? <><ListRow icon="chat" onPress={openChat} title="Message vendor" /><Divider inset={40} /></> : null}
                <ListRow icon="person" onPress={() => router.push({ pathname: '/vendor/[slug]', params: { slug: q.business.slug } })} title="Vendor profile" />
                {OPEN.includes(q.status) ? <><Divider inset={40} /><ListRow destructive icon="close" onPress={() => setWithdrawing(true)} title="Withdraw this enquiry" /></> : null}
              </View>
            </>
          );
        }}
      </QueryView>
      <BottomSheet
        footer={<Button label="Withdraw enquiry" loading={withdraw.isPending} onPress={() => withdraw.mutate(reason.trim() || undefined, { onSuccess: () => { setWithdrawing(false); toast.show('Enquiry withdrawn', 'info'); }, onError: (e) => Alert.alert('Not withdrawn', errorMessage(e)) })} variant="danger" />}
        onClose={() => setWithdrawing(false)}
        title="Withdraw this enquiry?"
        visible={withdrawing}
      >
        <AppText tone="muted" variant="bodySmall">The vendor is told you no longer need them. Any open quotation is cancelled.</AppText>
        <TextField label="Reason" multiline onChangeText={setReason} optional value={reason} />
      </BottomSheet>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  head: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md },
  flex: { flex: 1, gap: t.spacing.xs },
}));
