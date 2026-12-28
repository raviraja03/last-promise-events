import { useEffect, useState } from 'react';
import { router, type Href } from 'expo-router';

import type { NotificationView } from '@lp/contracts';
import { Pressable, View } from 'react-native';

import { AppText, createStyles, Divider, EmptyState, Icon, Screen, useTheme } from '@lp/ui-native';

import { useMarkAllNotificationsRead, useNotifications } from '@/features/notifications/api';
import { formatTimestamp } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';

function target(n: NotificationView): Href | null {
  const d = n.data ?? {};
  const id = (key: string) => (typeof d[key] === 'string' ? (d[key] as string) : null);
  if (id('bookingId')) return { pathname: '/bookings/[id]', params: { id: id('bookingId')! } };
  if (id('quotationId')) return { pathname: '/quotations/[id]', params: { id: id('quotationId')! } };
  if (id('conversationId')) return { pathname: '/inbox/[conversationId]', params: { conversationId: id('conversationId')! } };
  if (id('enquiryId')) return { pathname: '/leads/[id]', params: { id: id('enquiryId')! } };
  if (n.type.startsWith('VERIFICATION_')) return '/verification';
  return null;
}

export function NotificationsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const notifications = useNotifications();
  const markAll = useMarkAllNotificationsRead();
  const unread = notifications.data?.unread ?? 0;
  // Remember what was unread when the screen opened, so "New" stays visible after marking read.
  const [freshIds, setFreshIds] = useState<Set<string> | null>(null);
  if (freshIds === null && notifications.data) setFreshIds(new Set(notifications.data.items.filter((n) => !n.readAt).map((n) => n.id)));
  // Opening the list marks everything as read; unread items keep their badge until the next visit.
  useEffect(() => { if (unread > 0) markAll.mutate(); }, [unread > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <Screen edges={['bottom']} onRefresh={() => void notifications.refetch()} refreshing={notifications.isRefetching}>
      <QueryView loadingLabel="Loading notifications" query={notifications}>
        {({ items }) => items.length ? (
          <View>
            {items.map((n, i) => {
              const href = target(n);
              const fresh = freshIds?.has(n.id);
              return (
                <View key={n.id}>
                  {i > 0 ? <Divider /> : null}
                  <Pressable
                    accessibilityLabel={`${fresh ? 'New. ' : ''}${n.title}. ${n.body ?? ''} ${formatTimestamp(n.createdAt)}`}
                    accessibilityRole={href ? 'button' : 'text'}
                    disabled={!href}
                    onPress={href ? () => router.push(href) : undefined}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  >
                    <View style={[styles.dot, fresh && styles.dotOn]} />
                    <View style={styles.text}>
                      <AppText variant={fresh ? 'heading' : 'body'}>{n.title}</AppText>
                      {n.body ? <AppText tone="muted" variant="bodySmall">{n.body}</AppText> : null}
                      <AppText tone="muted" variant="caption">{formatTimestamp(n.createdAt)}</AppText>
                    </View>
                    {href ? <Icon color={colors.textMuted} name="chevronRight" size="sm" /> : null}
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : <EmptyState description="Updates about your leads, quotations and bookings appear here." icon="bell" title="You're all caught up" />}
      </QueryView>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  row: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.md, paddingVertical: t.spacing.md },
  pressed: { opacity: t.opacity.pressed },
  dot: { borderRadius: t.radii.full, height: 8, width: 8 },
  dotOn: { backgroundColor: t.colors.accent },
  text: { flex: 1, gap: 2 },
}));
