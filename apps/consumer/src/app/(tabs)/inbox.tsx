import { Pressable, View } from 'react-native';
import { router } from 'expo-router';

import { AppText, Avatar, createStyles, Divider, EmptyState, PageHeader, Screen } from '@lp/ui-native';

import { useIsSignedIn } from '@/features/auth/api/me';
import { useConversations } from '@/features/inbox/api';
import { formatTimestamp } from '@/shared/format';
import { QueryView } from '@/shared/ui/QueryView';
import { SignInPrompt } from '@/shared/ui/SignInPrompt';
import { useRefreshOnFocus } from '@/shared/useRefreshOnFocus';

export default function InboxScreen() {
  const styles = useStyles();
  const signedIn = useIsSignedIn();
  const conversations = useConversations(signedIn);
  useRefreshOnFocus(conversations);
  if (!signedIn) return <SignInPrompt description="Sign in to message vendors about your enquiries and receive their quotations." eyebrow="Messages" icon="chat" title="Inbox" />;

  return (
    <Screen edges={['top']} onRefresh={() => void conversations.refetch()} refreshing={conversations.isRefetching}>
      <PageHeader eyebrow="Messages" title="Inbox" />
      <QueryView loadingLabel="Loading conversations" query={conversations}>
        {(items) => items.length ? (
          <View>
            {items.map((c, i) => {
              const unread = c.unreadCount > 0;
              const preview = c.lastMessage ? `${c.lastMessage.senderSide === 'CONSUMER' ? 'You: ' : ''}${c.lastMessage.body}` : 'No messages yet';
              return (
                <View key={c.id}>
                  {i > 0 ? <Divider inset={64} /> : null}
                  <Pressable
                    accessibilityHint="Opens the conversation"
                    accessibilityLabel={`${c.business.displayName}, ${c.eventTitle}${unread ? `, ${c.unreadCount} unread` : ''}. ${preview}`}
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/chat/[id]', params: { id: c.id, title: c.business.displayName, enquiryId: c.enquiryId } })}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  >
                    <Avatar name={c.business.displayName} size={48} />
                    <View style={styles.text}>
                      <View style={styles.top}>
                        <AppText numberOfLines={1} style={styles.flex} variant={unread ? 'heading' : 'body'}>{c.business.displayName}</AppText>
                        <AppText tone={unread ? 'accent' : 'muted'} variant="caption">{formatTimestamp(c.lastMessageAt)}</AppText>
                      </View>
                      <AppText numberOfLines={1} tone="muted" variant="caption">{c.eventTitle}</AppText>
                      <View style={styles.top}>
                        <AppText numberOfLines={2} style={styles.flex} tone={unread ? 'text' : 'muted'} variant="bodySmall">{preview}</AppText>
                        {unread ? <View style={styles.count}><AppText tone="onPrimary" variant="caption">{c.unreadCount}</AppText></View> : null}
                      </View>
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : <EmptyState actionLabel="Explore vendors" description="When you send an enquiry, your conversation with the vendor appears here." icon="chat" onAction={() => router.push('/explore')} title="No messages yet" />}
      </QueryView>
    </Screen>
  );
}

const useStyles = createStyles((t) => ({
  row: { alignItems: 'flex-start', flexDirection: 'row', gap: t.spacing.md, paddingVertical: t.spacing.md },
  pressed: { opacity: t.opacity.pressed },
  text: { flex: 1, gap: 2 },
  top: { alignItems: 'center', flexDirection: 'row', gap: t.spacing.sm },
  flex: { flex: 1 },
  count: { alignItems: 'center', backgroundColor: t.colors.primary, borderRadius: t.radii.full, minWidth: 22, paddingHorizontal: 6, paddingVertical: 1 },
}));
