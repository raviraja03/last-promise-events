import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { accessibility, colors, palette, radii, spacing, typography } from '@lp/brand';
import { AppText, ErrorState, LoadingState, TextLink } from '@lp/ui-native';

import { useMarkRead, useMessages, useSendMessage } from '@/features/inbox/api';
import { errorMessage } from '@/shared/api/apiClient';
import { formatTimestamp } from '@/shared/format';

export default function ChatScreen() {
  const { id, title, enquiryId } = useLocalSearchParams<{ id: string; title?: string; enquiryId?: string }>();
  const messages = useMessages(id);
  const send = useSendMessage(id);
  const markRead = useMarkRead(id);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const items = messages.data?.pages.flatMap((p) => p.items) ?? [];
  const newestId = items[0]?.id;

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
        headerRight: enquiryId ? () => <TextLink label="Details" onPress={() => router.push({ pathname: '/enquiry/[id]', params: { id: enquiryId } })} /> : undefined,
      }} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0} style={styles.flex}>
        {messages.isPending ? <LoadingState label="Loading messages" /> : messages.isError ? <ErrorState message={errorMessage(messages.error)} onAction={() => void messages.refetch()} /> : (
          <FlatList
            contentContainerStyle={styles.list}
            data={items}
            inverted
            keyExtractor={(m) => m.id}
            ListFooterComponent={messages.isFetchingNextPage ? <ActivityIndicator color={colors.accent} /> : undefined}
            onEndReached={() => { if (messages.hasNextPage && !messages.isFetchingNextPage) void messages.fetchNextPage(); }}
            renderItem={({ item }) => item.senderSide === 'SYSTEM' ? (
              <AppText accessibilityRole="text" style={styles.system} tone="muted" variant="caption">{item.body}</AppText>
            ) : (
              <View accessibilityLabel={`${item.mine ? 'You' : item.senderName}: ${item.body}`} style={[styles.bubble, item.mine ? styles.mine : styles.theirs]}>
                {!item.mine ? <AppText tone="accent" variant="eyebrow">{item.senderName.toUpperCase()}</AppText> : null}
                <AppText style={item.mine ? styles.mineText : null} variant="bodySmall">{item.body}</AppText>
                <AppText style={[styles.time, item.mine && styles.mineTime]} variant="caption">{formatTimestamp(item.createdAt)}</AppText>
              </View>
            )}
          />
        )}
        {sendError ? <AppText accessibilityRole="alert" style={styles.error} variant="bodySmall">{sendError}</AppText> : null}
        <View style={styles.composer}>
          <TextInput accessibilityLabel="Message" maxLength={4000} multiline onChangeText={setDraft} placeholder="Write a message" placeholderTextColor={palette.taupe} selectionColor={colors.accent} style={styles.input} value={draft} />
          <Pressable accessibilityRole="button" accessibilityState={{ disabled: !draft.trim() || send.isPending }} disabled={!draft.trim() || send.isPending} onPress={submit} style={[styles.send, (!draft.trim() || send.isPending) && styles.sendDisabled]}>
            <AppText tone="onAccent" variant="label">{send.isPending ? '…' : 'Send'}</AppText>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: colors.background, flex: 1 },
  flex: { flex: 1 },
  list: { gap: spacing.sm, padding: spacing.md },
  bubble: { borderRadius: 14, gap: 2, maxWidth: '82%', paddingHorizontal: 14, paddingVertical: 10 },
  mine: { alignSelf: 'flex-end', backgroundColor: colors.accent },
  theirs: { alignSelf: 'flex-start', backgroundColor: 'rgba(248, 245, 239, 0.08)' },
  mineText: { color: palette.espresso },
  time: { color: palette.stone, fontSize: 11, textAlign: 'right' },
  mineTime: { color: palette.espresso, opacity: 0.7 },
  system: { alignSelf: 'center', fontSize: 12, maxWidth: '90%', paddingVertical: spacing.sm, textAlign: 'center' },
  composer: { alignItems: 'flex-end', borderTopColor: 'rgba(214, 173, 96, 0.25)', borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', gap: spacing.sm, padding: spacing.sm },
  input: { ...typography.bodySmall, borderColor: 'rgba(214, 173, 96, 0.45)', borderRadius: radii.sm, borderWidth: 1, color: colors.text, flex: 1, maxHeight: 120, minHeight: accessibility.minTouchTarget, paddingHorizontal: spacing.md, paddingVertical: 12 },
  send: { alignItems: 'center', backgroundColor: colors.accent, borderRadius: radii.sm, justifyContent: 'center', minHeight: accessibility.minTouchTarget, paddingHorizontal: spacing.md },
  sendDisabled: { opacity: 0.45 },
  error: { color: '#F2A7A7', paddingHorizontal: spacing.md },
});
