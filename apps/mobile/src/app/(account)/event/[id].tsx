import { Alert, View } from 'react-native';
import { Link, router, Stack, useLocalSearchParams } from 'expo-router';

import { budgetRangeLabels } from '@lp/contracts';
import { AppText, Avatar, Badge, Button, Card, createStyles, Divider, EmptyState, ListRow, Screen, SectionHeader, useToast } from '@lp/ui-native';

import { useDeleteEvent, useEvent, useEventEnquiries, useSaveEvent } from '@/features/events/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatDate, formatMoney, statusLabel, statusTone } from '@/shared/format';
import { Detail } from '@/shared/ui/Detail';
import { QueryView } from '@/shared/ui/QueryView';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function EventScreen() {
  const styles = useStyles();
  const toast = useToast();
  const { id } = useLocalSearchParams<{ id: string }>();
  const event = useEvent(id);
  const enquiries = useEventEnquiries(id);
  const save = useSaveEvent(id);
  const remove = useDeleteEvent(id);
  useRefreshOnFocus(event, enquiries);

  function confirmCancel() {
    Alert.alert('Cancel this event?', 'Vendors you contacted will still see your past messages.', [
      { text: 'Keep event', style: 'cancel' },
      { text: 'Cancel event', style: 'destructive', onPress: () => save.mutate({ status: 'CANCELLED' }, { onSuccess: () => toast.show('Event cancelled', 'info'), onError: (e) => Alert.alert('Not cancelled', errorMessage(e)) }) },
    ]);
  }
  function confirmDelete() {
    Alert.alert('Delete this event?', 'This removes the event and its enquiries. This cannot be undone.', [
      { text: 'Keep event', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(undefined, { onSuccess: () => { toast.show('Event deleted', 'info'); router.back(); }, onError: (e) => Alert.alert('Not deleted', errorMessage(e)) }) },
    ]);
  }

  return (
    <Screen edges={['bottom']} onRefresh={() => { void event.refetch(); void enquiries.refetch(); }} refreshing={event.isRefetching}>
      <QueryView loadingLabel="Loading event" query={event}>
        {(e) => (
          <>
            <Stack.Screen options={{ title: 'Event' }} />
            <View style={styles.head}>
              <Badge label={statusLabel(e.status)} tone={statusTone(e.status)} />
              <AppText accessibilityRole="header" variant="title">{e.title}</AppText>
              <AppText tone="muted">{e.eventType} · {formatDate(e.eventDate)}{e.dateFlexible ? ' (flexible)' : ''}</AppText>
            </View>
            <Card>
              <Detail label="Where" value={[e.location, e.city].filter(Boolean).join(', ')} />
              {e.expectedGuests ? <Detail label="Guests" value={String(e.expectedGuests)} /> : null}
              {e.budgetRange ? <Detail label="Budget" value={budgetRangeLabels[e.budgetRange]} /> : null}
              {e.notes ? <><Divider spacing={4} /><AppText tone="muted" variant="bodySmall">{e.notes}</AppText></> : null}
            </Card>
            {e.status !== 'CANCELLED' ? (
              <View style={styles.actions}>
                <Link asChild href="/explore"><Button accessibilityRole="link" icon="search" label={e.counts.enquiries ? 'Find more vendors' : 'Find vendors for this event'} /></Link>
                <Link asChild href={{ pathname: '/event/edit/[id]', params: { id: e.id } }}><Button accessibilityRole="link" icon="edit" label="Edit details" variant="secondary" /></Link>
              </View>
            ) : null}

            <SectionHeader eyebrow="Vendors contacted" title="Enquiries" />
            <QueryView loadingLabel="Loading enquiries" query={enquiries}>
              {(items) => items.length ? items.map((q) => {
                const status = q.booking?.status ?? q.status;
                return (
                  <Card accessibilityHint="Opens the enquiry" accessibilityLabel={`${q.business.displayName}, ${statusLabel(status)}`} key={q.id} onPress={() => router.push({ pathname: '/enquiry/[id]', params: { id: q.id } })}>
                    <View style={styles.row}>
                      <Avatar name={q.business.displayName} size={44} />
                      <View style={styles.flex}>
                        <AppText numberOfLines={1} variant="heading">{q.business.displayName}</AppText>
                        <AppText tone="muted" variant="caption">{q.quotations[0] ? `Quote ${formatMoney(q.quotations[0].total)}` : 'Awaiting quotation'}</AppText>
                      </View>
                      <Badge label={statusLabel(status)} tone={statusTone(status)} />
                    </View>
                  </Card>
                );
              }) : <EmptyState description="Explore vendors and request a quotation for this event." icon="search" title="No vendors contacted yet" />}
            </QueryView>

            <View style={styles.danger}>
              {e.status === 'PLANNING' ? <ListRow destructive icon="close" onPress={confirmCancel} title="Cancel this event" /> : null}
              {e.counts.bookings === 0 ? <ListRow destructive icon="trash" onPress={confirmDelete} title="Delete this event" /> : null}
            </View>
          </>
        )}
      </QueryView>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  head: { gap: t.spacing.xs },
  actions: { gap: t.spacing.sm },
  row: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md },
  flex: { flex: 1, gap: 2 },
  danger: { marginTop: t.spacing.lg },
}));
