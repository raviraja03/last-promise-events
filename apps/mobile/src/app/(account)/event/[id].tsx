import { Alert, StyleSheet, View } from 'react-native';
import { Link, router, Stack, useLocalSearchParams } from 'expo-router';

import { budgetRangeLabels } from '@lp/contracts';
import { spacing } from '@lp/brand';
import { AppText, Badge, Button, Card, Screen, SectionHeader, TextLink } from '@lp/ui-native';

import { useDeleteEvent, useEvent, useEventEnquiries, useSaveEvent } from '@/features/events/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatDate, formatMoney, statusLabel, statusTone } from '@/shared/format';
import { Detail } from '@/shared/ui/Detail';
import { QueryView } from '@/shared/ui/QueryView';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function EventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const event = useEvent(id);
  const enquiries = useEventEnquiries(id);
  const save = useSaveEvent(id);
  const remove = useDeleteEvent(id);
  useRefreshOnFocus(event, enquiries);

  function confirmCancel() {
    Alert.alert('Cancel this event?', 'Vendors you contacted will still see your past messages.', [
      { text: 'Keep event', style: 'cancel' },
      { text: 'Cancel event', style: 'destructive', onPress: () => save.mutate({ status: 'CANCELLED' }, { onError: (e) => Alert.alert('Not cancelled', errorMessage(e)) }) },
    ]);
  }
  function confirmDelete() {
    Alert.alert('Delete this event?', 'This removes the event and its enquiries. This cannot be undone.', [
      { text: 'Keep event', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate(undefined, { onSuccess: () => router.back(), onError: (e) => Alert.alert('Not deleted', errorMessage(e)) }) },
    ]);
  }

  return (
    <Screen align="top" edges={['bottom']} onRefresh={() => { void event.refetch(); void enquiries.refetch(); }} refreshing={event.isRefetching}>
      <QueryView query={event}>
        {(e) => (
          <>
            <Stack.Screen options={{ title: e.title }} />
            <Badge label={statusLabel(e.status)} tone={statusTone(e.status)} />
            <AppText accessibilityRole="header" variant="title">{e.title}</AppText>
            <Card>
              <Detail label="Type" value={e.eventType} />
              <Detail label="Date" value={`${formatDate(e.eventDate)}${e.dateFlexible ? ' (flexible)' : ''}`} />
              <Detail label="Where" value={[e.location, e.city].filter(Boolean).join(', ')} />
              {e.expectedGuests ? <Detail label="Guests" value={String(e.expectedGuests)} /> : null}
              {e.budgetRange ? <Detail label="Budget" value={budgetRangeLabels[e.budgetRange]} /> : null}
              {e.notes ? <AppText tone="muted" variant="bodySmall">{e.notes}</AppText> : null}
            </Card>
            {e.status !== 'CANCELLED' ? (
              <View style={styles.actions}>
                <Link asChild href="/explore"><Button accessibilityRole="link" label={e.counts.enquiries ? 'Find more vendors' : 'Find vendors for this event'} /></Link>
                <Link asChild href={{ pathname: '/event/edit/[id]', params: { id: e.id } }}><Button accessibilityRole="link" label="Edit details" variant="secondary" /></Link>
              </View>
            ) : null}

            <SectionHeader eyebrow="Vendors contacted" title="Enquiries and bookings" />
            <QueryView query={enquiries}>
              {(items) => items.length ? items.map((q) => (
                <Card key={q.id} onPress={() => router.push({ pathname: '/enquiry/[id]', params: { id: q.id } })}>
                  <Badge label={statusLabel(q.booking?.status ?? q.status)} tone={statusTone(q.booking?.status ?? q.status)} />
                  <AppText variant="heading">{q.business.displayName}</AppText>
                  <AppText tone="muted" variant="bodySmall">{q.reference}{q.quotations[0] ? ` · Quote ${formatMoney(q.quotations[0].total)}` : ''}</AppText>
                </Card>
              )) : <AppText tone="muted">No enquiries yet. Explore vendors and request a quotation.</AppText>}
            </QueryView>

            <View style={styles.danger}>
              {e.status === 'PLANNING' ? <TextLink accessibilityRole="button" label="Cancel this event" onPress={confirmCancel} /> : null}
              {e.counts.bookings === 0 ? <TextLink accessibilityRole="button" label="Delete this event" onPress={confirmDelete} /> : null}
            </View>
          </>
        )}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
  danger: { gap: spacing.sm, marginTop: spacing.lg },
});
