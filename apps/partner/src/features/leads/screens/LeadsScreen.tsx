import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';

import type { EnquiryView } from '@lp/contracts';
import { AppText, Badge, Card, createStyles, EmptyState, Icon, PageHeader, Screen, Tabs, useTheme } from '@lp/ui-native';

import { useLeads } from '@/features/leads/api';
import { formatDate, formatTimestamp, statusLabel, statusTone } from '@/shared/format';
import { PagedList } from '@/shared/ui/PagedList';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

function LeadCard({ lead }: { lead: EnquiryView }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { event } = lead;
  return (
    <Card accessibilityHint="Opens the lead" accessibilityLabel={`${lead.consumer.firstName}, ${event.eventType} in ${event.city}, ${formatDate(event.eventDate)}, ${statusLabel(lead.status)}`} onPress={() => router.push({ pathname: '/leads/[id]', params: { id: lead.id } })}>
      <View style={styles.row}>
        <AppText numberOfLines={1} style={styles.flex} variant="heading">{lead.consumer.firstName} · {event.eventType}</AppText>
        <Badge label={statusLabel(lead.status)} tone={statusTone(lead.status)} />
      </View>
      <View style={styles.meta}>
        <Icon color={colors.textMuted} name="calendar" size="sm" />
        <AppText style={styles.flex} tone="muted" variant="bodySmall">{formatDate(event.eventDate)} · {event.city}{event.expectedGuests ? ` · ${event.expectedGuests} guests` : ''}</AppText>
      </View>
      <AppText numberOfLines={2} tone="muted" variant="bodySmall">“{lead.message}”</AppText>
      <AppText tone="muted" variant="caption">Received {formatTimestamp(lead.createdAt)}</AppText>
    </Card>
  );
}

export function LeadsScreen() {
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const leads = useLeads(filter);
  useRefreshOnFocus(leads);
  return (
    <Screen edges={['top']} onRefresh={() => void leads.refetch()} refreshing={leads.isRefetching && !leads.isFetchingNextPage}>
      <PageHeader eyebrow="Enquiries" title="Leads" />
      <Tabs onChange={setFilter} options={[{ value: 'open', label: 'Open' }, { value: 'all', label: 'All' }]} value={filter} />
      <PagedList
        empty={<EmptyState description="When a customer asks you for a quotation, it appears here." icon="briefcase" title={filter === 'open' ? 'No open leads' : 'No leads yet'} />}
        loadingLabel="Loading leads"
        query={leads}
        renderItem={(lead) => <LeadCard lead={lead} />}
      />
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  row: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.sm, justifyContent: 'space-between' },
  meta: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  flex: { flex: 1 },
}));
