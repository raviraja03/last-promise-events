import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { NotificationView, Page } from '@lp/contracts';

import { api } from '@/shared/api/apiClient';

type NotificationPage = Page<NotificationView> & { unread: number };

export const useNotifications = (enabled = true) => useQuery({ queryKey: ['notifications'], queryFn: () => api.get<NotificationPage>('/notifications', { app: 'CONSUMER', limit: 50 }), enabled, refetchInterval: 60_000 });

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: () => api.post('/notifications/read', { app: 'CONSUMER' }), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }) });
}
