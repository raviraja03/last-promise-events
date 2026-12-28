import { useState } from 'react';
import { Linking, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { budgetRangeLabels } from '@lp/contracts';
import { AppText, Avatar, Badge, Button, Card, createStyles, Detail, Divider, ListRow, Notice, Screen, SectionHeader, useToast } from '@lp/ui-native';

import { useCan } from '@/features/business/api';
import { useDeclineLead, useLead } from '@/features/leads/api';
import { formatDate, formatMoney, formatTimestamp, statusLabel, statusTone } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';
import { ReasonSheet } from '@/shared/ui/ReasonSheet';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

const OPEN = ['NEW', 'VIEWED', 'RESPONDED', 'QUOTED'];

export function LeadScreen() {
  const styles = useStyles();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const lead = useLead(id);
  const decline = useDeclineLead(id);
  const canQuote = useCan('quotations.send');
  const [declining, setDeclining] = useState(false);
  useRefreshOnFocus(lead);

  const l = lead.data;
  const open = Boolean(l && OPEN.includes(l.status));
  const draft = l?.quotations.find((q) => q.status === 'DRAFT');
  const live = l?.quotations.find((q) => q.status === 'SENT');
  const openQuotation = (quotationId: string) => router.push({ pathname: '/quotations/[id]', params: { id: quotationId } });
  const openChat = () => l?.conversationId && router.push({ pathname: '/inbox/[conversationId]', params: { conversationId: l.conversationId, title: l.consumer.firstName, leadId: l.id } });

  // The single most useful next action, pinned at the bottom.
  const footer = !l ? undefined
    : l.booking ? <Button label="View booking" onPress={() => router.push({ pathname: '/bookings/[id]', params: { id: l.booking!.id } })} />
    : open && canQuote && draft ? <Button label="Finish your draft quotation" onPress={() => openQuotation(draft.id)} />
    : open && canQuote && !live ? <Button label="Create a quotation" onPress={() => router.push({ pathname: '/quotations/new', params: { leadId: l.id } })} />
    : l.conversationId ? <Button icon="chat" label="Message customer" onPress={openChat} />
    : undefined;

  return (
    <Screen edges={['bottom']} footer={footer} onRefresh={() => void lead.refetch()} refreshing={lead.isRefetching}>
      <QueryView loadingLabel="Loading lead" query={lead}>
        {(l) => (
          <>
            <View style={styles.head}>
              <Avatar name={l.consumer.firstName} size={56} />
              <View style={styles.flex}>
                <Badge label={statusLabel(l.status)} tone={statusTone(l.status)} />
                <AppText accessibilityRole="header" variant="headline">{l.consumer.firstName}</AppText>
                <AppText tone="muted" variant="caption">Received {formatTimestamp(l.createdAt)} · Ref. {l.reference}</AppText>
              </View>
            </View>

            {l.status === 'DECLINED' ? <Notice message={l.declinedReason ? `Reason: ${l.declinedReason}` : 'The customer has been told.'} title="You declined this lead" /> : null}
            {l.status === 'WITHDRAWN' ? <Notice message="The customer no longer needs a quotation." title="Withdrawn by the customer" /> : null}
            {l.status === 'CLOSED' ? <Notice message="This lead is closed." /> : null}

            <Card variant="sunken"><AppText>“{l.message}”</AppText></Card>

            <SectionHeader eyebrow="The event" title={l.event.title} />
            <Card>
              <Detail label="Type" value={l.event.eventType} />
              <Detail label="Date" value={`${formatDate(l.event.eventDate)}${l.event.eventDate && l.event.dateFlexible ? ' (flexible)' : ''}`} />
              <Detail label="Place" value={[l.event.location, l.event.city].filter(Boolean).join(', ')} />
              {l.event.expectedGuests ? <Detail label="Guests" value={String(l.event.expectedGuests)} /> : null}
              {l.event.budgetRange ? <Detail label="Budget" value={budgetRangeLabels[l.event.budgetRange]} /> : null}
              {l.service ? <Detail label="Service" value={l.service.title} /> : null}
            </Card>

            {l.quotations.length ? (
              <>
                <SectionHeader eyebrow="Your offer" title="Quotations" />
                {l.quotations.map((q) => (
                  <Card accessibilityHint="Opens the quotation" accessibilityLabel={`Version ${q.version}, ${formatMoney(q.total)}, ${statusLabel(q.status)}`} key={q.id} onPress={() => openQuotation(q.id)}>
                    <View style={styles.row}>
                      <AppText style={styles.flex} tone="muted" variant="caption">Version {q.version} · Ref. {q.reference}</AppText>
                      <Badge label={statusLabel(q.status)} tone={statusTone(q.status)} />
                    </View>
                    <AppText variant="amountLarge">{formatMoney(q.total)}</AppText>
                  </Card>
                ))}
              </>
            ) : null}

            <SectionHeader title="Contact" />
            <View>
              {l.conversationId ? <ListRow icon="chat" onPress={openChat} title="Message in the app" /> : null}
              {l.consumer.phone ? <><Divider inset={40} /><ListRow icon="person" onPress={() => void Linking.openURL(`tel:${l.consumer.phone}`).catch(() => toast.show('This device cannot make calls', 'error'))} subtitle={l.consumer.phone} title="Call" /></> : null}
              {l.consumer.email ? <><Divider inset={40} /><ListRow icon="mail" onPress={() => void Linking.openURL(`mailto:${l.consumer.email}`).catch(() => toast.show('No email app is set up', 'error'))} subtitle={l.consumer.email} title="Email" /></> : null}
              {OPEN.includes(l.status) && canQuote ? <><Divider inset={40} /><ListRow destructive icon="close" onPress={() => setDeclining(true)} title="Decline this lead" /></> : null}
            </View>
          </>
        )}
      </QueryView>
      <ReasonSheet
        actionLabel="Decline lead"
        description="The customer sees your reason. Any open quotation is withdrawn."
        onClose={() => setDeclining(false)}
        onSubmit={async (reason) => { await decline.mutateAsync(reason); toast.show('Lead declined', 'info'); }}
        title="Decline this lead?"
        visible={declining}
      />
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  head: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md },
  row: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.sm },
  flex: { flex: 1, gap: t.spacing.xs },
}));
