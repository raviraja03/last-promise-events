import { useEffect, useState } from 'react';
import { router, type Href } from 'expo-router';

import type { NotificationView } from '@lp/contracts';
import { AppText, Badge, Card, EmptyState, Screen } from '@lp/ui-native';

import { useMarkAllNotificationsRead, useNotifications } from '@/features/notifications/api';
import { formatTimestamp } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';

function target(n: NotificationView): Href | null {
  const d = n.data ?? {};
  const id = (key: string) => (typeof d[key] === 'string' ? (d[key] as string) : null);
  if (id('bookingId')) return { pathname: '/booking/[id]', params: { id: id('bookingId')! } };
  if (id('quotationId')) return { pathname: '/quotation/[id]', params: { id: id('quotationId')! } };
  if (id('conversationId')) return { pathname: '/chat/[id]', params: { id: id('conversationId')! } };
  if (id('enquiryId')) return { pathname: '/enquiry/[id]', params: { id: id('enquiryId')! } };
  return null;
}

export default function NotificationsScreen() {
  const notifications = useNotifications();
  const markAll = useMarkAllNotificationsRead();
  const unread = notifications.data?.unread ?? 0;
  // Remember what was unread when the screen opened, so "New" stays visible after marking read.
  const [freshIds, setFreshIds] = useState<Set<string> | null>(null);
  if (freshIds === null && notifications.data) setFreshIds(new Set(notifications.data.items.filter((n) => !n.readAt).map((n) => n.id)));
  // Opening the list marks everything as read; unread items keep their badge until the next visit.
  useEffect(() => { if (unread > 0) markAll.mutate(); }, [unread > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen align="top" edges={['bottom']} onRefresh={() => void notifications.refetch()} refreshing={notifications.isRefetching}>
      <QueryView query={notifications}>
        {({ items }) => items.length ? items.map((n) => {
          const href = target(n);
          return (
            <Card key={n.id} onPress={href ? () => router.push(href) : undefined}>
              {freshIds?.has(n.id) ? <Badge label="New" /> : null}
              <AppText variant="heading">{n.title}</AppText>
              {n.body ? <AppText tone="muted" variant="bodySmall">{n.body}</AppText> : null}
              <AppText tone="muted" variant="caption">{formatTimestamp(n.createdAt)}</AppText>
            </Card>
          );
        }) : <EmptyState description="Updates about your enquiries, quotations and bookings appear here." title="You're all caught up" />}
      </QueryView>
    </Screen>
  );
}
