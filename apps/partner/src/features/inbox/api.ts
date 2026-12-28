import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { ConversationView, MessageView, Page } from '@lp/contracts';

import { businessKey, useBusinessId, useInvalidateBusiness } from '@/features/business/api';
import { api } from '@/shared/api/apiClient';

/** Polling keeps the inbox fresh while push notifications are not configured. */
export function useConversations() {
  const id = useBusinessId();
  return useQuery({ queryKey: businessKey(id, 'conversations'), queryFn: () => api.get<Page<ConversationView>>('/conversations', { businessId: id, limit: 50 }).then((r) => r.items), enabled: Boolean(id), refetchInterval: 30_000 });
}

export const useUnreadCount = () => (useConversations().data ?? []).reduce((sum, c) => sum + c.unreadCount, 0);

export function useMessages(conversationId: string) {
  const id = useBusinessId();
  return useInfiniteQuery({
    queryKey: businessKey(id, 'messages', conversationId),
    queryFn: ({ pageParam }) => api.get<Page<MessageView>>(`/conversations/${conversationId}/messages`, { cursor: pageParam, limit: 30 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(id),
    refetchInterval: 10_000,
  });
}

/** The first reply also moves the lead to "Replied", so the whole business is refreshed. */
export function useSendMessage(conversationId: string) {
  const invalidate = useInvalidateBusiness();
  return useMutation({ mutationFn: (body: string) => api.post<MessageView>(`/conversations/${conversationId}/messages`, { body }), onSuccess: invalidate });
}

export function useMarkRead(conversationId: string) {
  const id = useBusinessId();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.post(`/conversations/${conversationId}/read`),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: businessKey(id, 'conversations') }), queryClient.invalidateQueries({ queryKey: businessKey(id, 'dashboard') })]),
  });
}
