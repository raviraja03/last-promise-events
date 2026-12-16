import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ConversationView, MessageView, Page } from '@lp/contracts';

import { useIsSignedIn } from '@/features/auth/api/me';
import { api } from '@/shared/api/apiClient';

/** Polling keeps the inbox fresh while push notifications are not configured. */
export const useConversations = (enabled = true) => useQuery({ queryKey: ['conversations'], queryFn: () => api.get<Page<ConversationView>>('/conversations', { limit: 50 }).then((r) => r.items), enabled, refetchInterval: 30_000 });

export function useUnreadCount() {
  const signedIn = useIsSignedIn();
  const { data } = useConversations(signedIn);
  return signedIn ? (data ?? []).reduce((sum, c) => sum + c.unreadCount, 0) : 0;
}

export function useMessages(conversationId: string) {
  return useInfiniteQuery({
    queryKey: ['messages', conversationId],
    queryFn: ({ pageParam }) => api.get<Page<MessageView>>(`/conversations/${conversationId}/messages`, { cursor: pageParam, limit: 30 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: 10_000,
  });
}

export function useSendMessage(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.post<MessageView>(`/conversations/${conversationId}/messages`, { body }),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ['messages', conversationId] }), queryClient.invalidateQueries({ queryKey: ['conversations'] })]),
  });
}

export function useMarkRead(conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: () => api.post(`/conversations/${conversationId}/read`), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['conversations'] }) });
}
