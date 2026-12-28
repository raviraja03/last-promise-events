import { useState } from 'react';
import { Link, router } from 'expo-router';

import { Button, EmptyState, PageHeader, Screen, Tabs } from '@lp/ui-native';

import { useIsSignedIn } from '@/features/auth/api/me';
import { useBookings } from '@/features/bookings/api';
import { useEvents } from '@/features/events/api';
import { BookingCard, EventCard } from '@/shared/ui/cards';
import { QueryView } from '@/shared/ui/QueryView';
import { SignInPrompt } from '@/shared/ui/SignInPrompt';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

type Section = 'events' | 'bookings';

export default function EventsScreen() {
  const signedIn = useIsSignedIn();
  const events = useEvents(signedIn);
  const bookings = useBookings(signedIn);
  const [view, setView] = useState<Section>('events');
  useRefreshOnFocus(events, bookings);
  if (!signedIn) return <SignInPrompt description="Create an account to plan events, contact vendors and keep every quotation and booking in one place." eyebrow="Planning" icon="calendar" title="My Events" />;

  return (
    <Screen edges={['top']} onRefresh={() => { void events.refetch(); void bookings.refetch(); }} refreshing={events.isRefetching || bookings.isRefetching}>
      <PageHeader eyebrow="Planning" title="My Events" />
      <Tabs onChange={setView} options={[{ value: 'events', label: 'Events', count: events.data?.length }, { value: 'bookings', label: 'Bookings', count: bookings.data?.length }]} value={view} />
      {view === 'events' ? (
        <>
          <Link asChild href="/event/new"><Button accessibilityRole="link" icon="plus" label="Plan a new event" /></Link>
          <QueryView loadingLabel="Loading your events" query={events}>
            {(items) => items.length ? items.map((e) => <EventCard event={e} key={e.id} />)
              : <EmptyState description="Add your wedding, celebration or corporate event, then invite vendors to quote." icon="calendar" title="No events yet" />}
          </QueryView>
        </>
      ) : (
        <QueryView loadingLabel="Loading your bookings" query={bookings}>
          {(items) => items.length ? items.map((b) => <BookingCard booking={b} key={b.id} />)
            : <EmptyState actionLabel="Explore vendors" description="When you accept a quotation, the booking appears here while the vendor confirms your date." icon="bookmark" onAction={() => router.push('/explore')} title="No bookings yet" />}
        </QueryView>
      )}
    </Screen>
  );
}
