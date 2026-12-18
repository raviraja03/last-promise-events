import { Link, router } from 'expo-router';

import { AppText, Badge, Button, Card, EmptyState, Screen, SectionHeader } from '@lp/ui-native';

import { useIsSignedIn } from '@/features/auth/api/me';
import { useBookings } from '@/features/bookings/api';
import { useEvents } from '@/features/events/api';
import { formatDate, formatMoney, statusLabel, statusTone } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';
import { SignInPrompt } from '@/shared/ui/SignInPrompt';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function EventsScreen() {
  const signedIn = useIsSignedIn();
  const events = useEvents(signedIn);
  const bookings = useBookings(signedIn);
  useRefreshOnFocus(events, bookings);
  if (!signedIn) return <SignInPrompt description="Create an account to plan events, contact vendors and keep every quotation and booking in one place." title="Your events live here" />;

  return (
    <Screen align="top" edges={['top']} onRefresh={() => { void events.refetch(); void bookings.refetch(); }} refreshing={events.isRefetching || bookings.isRefetching}>
      <SectionHeader eyebrow="Planning" title="My events" />
      <Link asChild href="/event/new"><Button accessibilityRole="link" label="Plan a new event" /></Link>
      <QueryView query={events}>
        {(items) => items.length ? items.map((e) => (
          <Card accessibilityLabel={`${e.title}, ${formatDate(e.eventDate)}`} key={e.id} onPress={() => router.push({ pathname: '/event/[id]', params: { id: e.id } })}>
            <Badge label={statusLabel(e.status)} tone={statusTone(e.status)} />
            <AppText variant="heading">{e.title}</AppText>
            <AppText tone="muted" variant="bodySmall">{e.eventType} · {e.city} · {formatDate(e.eventDate)}</AppText>
            <AppText tone="accent" variant="bodySmall">{e.counts.enquiries} enquir{e.counts.enquiries === 1 ? 'y' : 'ies'} · {e.counts.bookings} booking{e.counts.bookings === 1 ? '' : 's'}</AppText>
          </Card>
        )) : <EmptyState description="Add your wedding, celebration or corporate event, then invite vendors to quote." title="No events yet" />}
      </QueryView>

      {bookings.data?.length ? (
        <>
          <SectionHeader eyebrow="With vendors" title="Bookings" />
          {bookings.data.map((b) => (
            <Card key={b.id} onPress={() => router.push({ pathname: '/booking/[id]', params: { id: b.id } })}>
              <Badge label={statusLabel(b.status)} tone={statusTone(b.status)} />
              <AppText variant="heading">{b.business.displayName}</AppText>
              <AppText tone="muted" variant="bodySmall">{b.event.title} · {formatDate(b.serviceDate)} · {formatMoney(b.total)}</AppText>
            </Card>
          ))}
        </>
      ) : null}
    </Screen>
  );
}
