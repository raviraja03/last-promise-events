import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { accessibility } from '@lp/brand';
import { AppText, createStyles, ErrorState, FormError, Icon, SkeletonList, TextLink, useTheme } from '@lp/ui-native';

import { useMarkRead, useMessages, useSendMessage } from '@/features/inbox/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatTimestamp } from '@/shared/format';

export function ChatScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const { conversationId: id, title, leadId } = useLocalSearchParams<{ conversationId: string; title?: string; leadId?: string }>();
  const messages = useMessages(id);
  const send = useSendMessage(id);
  const markRead = useMarkRead(id);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const items = messages.data?.pages.flatMap((p) => p.items) ?? [];
  const newestId = items[0]?.id;
  const canSend = Boolean(draft.trim()) && !send.isPending;

  // Mark as read whenever a newer message is shown.
  useEffect(() => { if (newestId) markRead.mutate(); }, [newestId]); // eslint-disable-line react-hooks/exhaustive-deps

  function submit() {
    const body = draft.trim();
    if (!body || send.isPending) return;
    setSendError(null);
    send.mutate(body, { onSuccess: () => setDraft(''), onError: (e) => setSendError(errorMessage(e)) });
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.safe}>
      <Stack.Screen options={{
        title: title ?? 'Conversation',
        headerRight: leadId ? () => <TextLink accessibilityHint="Opens the lead for this conversation" label="Details" onPress={() => router.push({ pathname: '/leads/[id]', params: { id: leadId } })} /> : undefined,
      }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0} style={styles.flex}>
        {messages.isPending ? <View style={styles.pad}><SkeletonList count={3} label="Loading messages" /></View> : messages.isError ? <ErrorState message={errorMessage(messages.error)} onAction={() => void messages.refetch()} title="Couldn't load messages" /> : (
          <FlatList
            contentContainerStyle={styles.list}
            data={items}
            inverted
            keyboardDismissMode="interactive"
            keyExtractor={(m) => m.id}
            ListFooterComponent={messages.isFetchingNextPage ? <ActivityIndicator color={colors.accent} /> : undefined}
            onEndReached={() => { if (messages.hasNextPage && !messages.isFetchingNextPage) void messages.fetchNextPage(); }}
            renderItem={({ item }) => item.senderSide === 'SYSTEM' ? (
              <View style={styles.system}>
                <AppText align="center" tone="muted" variant="caption">{item.body}</AppText>
              </View>
            ) : (
              <View accessibilityLabel={`${item.mine ? 'You' : item.senderName}, ${formatTimestamp(item.createdAt)}: ${item.body}`} accessible style={[styles.bubble, item.mine ? styles.mine : styles.theirs]}>
                {!item.mine ? <AppText tone="accent" variant="caption">{item.senderName}</AppText> : null}
                <AppText tone={item.mine ? 'onPrimary' : 'text'} variant="body">{item.body}</AppText>
                <AppText style={styles.time} tone={item.mine ? 'onPrimary' : 'muted'} variant="caption">{formatTimestamp(item.createdAt)}</AppText>
              </View>
            )}
          />
        )}
        {sendError ? <View style={styles.pad}><FormError message={sendError} /></View> : null}
        <View style={styles.composer}>
          <TextInput accessibilityLabel="Message" maxLength={4000} multiline onChangeText={setDraft} placeholder="Write a message" placeholderTextColor={colors.textMuted} selectionColor={colors.accent} style={styles.input} value={draft} />
          <Pressable accessibilityLabel="Send message" accessibilityRole="button" accessibilityState={{ disabled: !canSend, busy: send.isPending }} disabled={!canSend} onPress={submit} style={[styles.send, !canSend && styles.sendDisabled]}>
            {send.isPending ? <ActivityIndicator color={colors.onPrimary} size="small" /> : <Icon color={colors.onPrimary} name="send" />}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const useStyles = createStyles((t) => ({
  safe: { backgroundColor: t.colors.background, flex: 1 },
  flex: { flex: 1 },
  pad: { padding: t.spacing.md },
  list: { gap: t.spacing.sm, padding: t.spacing.md },
  bubble: { borderRadius: t.radii.lg, gap: 2, maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10 },
  mine: { alignSelf: 'flex-end', backgroundColor: t.colors.primary, borderBottomRightRadius: t.radii.sm },
  theirs: { alignSelf: 'flex-start', backgroundColor: t.colors.surface, borderBottomLeftRadius: t.radii.sm, borderColor: t.colors.border, borderWidth: t.borders.width },
  time: { opacity: 0.8, textAlign: 'right' },
  system: { alignSelf: 'center', backgroundColor: t.colors.surfaceSunken, borderRadius: t.radii.md, marginVertical: t.spacing.xs, maxWidth: '90%', paddingHorizontal: t.spacing.md, paddingVertical: t.spacing.sm },
  composer: { alignItems: 'flex-end', backgroundColor: t.colors.background, borderTopColor: t.colors.border, borderTopWidth: t.borders.width, flexDirection: 'row', gap: t.spacing.sm, padding: t.spacing.sm },
  input: { ...t.typography.body, backgroundColor: t.colors.surface, borderColor: t.colors.borderStrong, borderRadius: 24, borderWidth: t.borders.width, color: t.colors.text, flex: 1, maxHeight: 120, minHeight: accessibility.minTouchTarget, paddingHorizontal: t.spacing.md, paddingTop: 12, paddingBottom: 12 },
  send: { alignItems: 'center', backgroundColor: t.colors.primary, borderRadius: t.radii.full, height: accessibility.minTouchTarget, justifyContent: 'center', width: accessibility.minTouchTarget },
  sendDisabled: { opacity: t.opacity.disabled },
}));
