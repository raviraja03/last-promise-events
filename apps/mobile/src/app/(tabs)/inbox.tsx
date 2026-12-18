import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { spacing } from '@lp/brand';
import { AppText, Badge, Card, EmptyState, Screen, SectionHeader } from '@lp/ui-native';

import { useIsSignedIn } from '@/features/auth/api/me';
import { useConversations } from '@/features/inbox/api';
import { formatTimestamp } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';
import { SignInPrompt } from '@/shared/ui/SignInPrompt';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function InboxScreen() {
  const signedIn = useIsSignedIn();
  const conversations = useConversations(signedIn);
  useRefreshOnFocus(conversations);
  if (!signedIn) return <SignInPrompt description="Sign in to message vendors about your enquiries and receive their quotations." title="Your conversations" />;

  return (
    <Screen align="top" edges={['top']} onRefresh={() => void conversations.refetch()} refreshing={conversations.isRefetching}>
      <SectionHeader eyebrow="Messages" title="Inbox" />
      <QueryView query={conversations}>
        {(items) => items.length ? items.map((c) => (
          <Card accessibilityLabel={`${c.business.displayName}${c.unreadCount ? `, ${c.unreadCount} unread` : ''}`} key={c.id} onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id, title: c.business.displayName, enquiryId: c.enquiryId } })}>
            <View style={styles.row}>
              <AppText style={styles.name} variant="heading">{c.business.displayName}</AppText>
              <AppText tone="muted" variant="caption">{formatTimestamp(c.lastMessageAt)}</AppText>
            </View>
            <AppText tone="muted" variant="bodySmall">{c.eventTitle} · {c.enquiryReference}</AppText>
            {c.lastMessage ? <AppText numberOfLines={2} variant="bodySmall">{c.lastMessage.senderSide === 'CONSUMER' ? 'You: ' : ''}{c.lastMessage.body}</AppText> : null}
            {c.unreadCount ? <Badge label={`${c.unreadCount} new`} /> : null}
          </Card>
        )) : <EmptyState description="When you send an enquiry, your conversation with the vendor appears here." title="No messages yet" />}
      </QueryView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'baseline', flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between' },
  name: { flex: 1 },
});
