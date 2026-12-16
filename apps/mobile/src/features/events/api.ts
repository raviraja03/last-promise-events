import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { EnquiryView, EventInput, EventView, Page } from '@lp/contracts';

import { api } from '@/shared/api/apiClient';

export const useEvents = (enabled = true) => useQuery({ queryKey: ['events'], queryFn: () => api.get<Page<EventView>>('/events', { limit: 50 }).then((r) => r.items), enabled });
export const useEvent = (id: string) => useQuery({ queryKey: ['event', id], queryFn: () => api.get<EventView>(`/events/${id}`) });
export const useEventEnquiries = (eventId: string) => useQuery({ queryKey: ['enquiries', { eventId }], queryFn: () => api.get<Page<EnquiryView>>('/enquiries', { eventId, limit: 50 }).then((r) => r.items) });

export function useSaveEvent(id?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: EventInput | (Partial<EventInput> & { status?: 'PLANNING' | 'CANCELLED' })) => (id ? api.patch<EventView>(`/events/${id}`, input) : api.post<EventView>('/events', input)),
    onSuccess: (event) => {
      queryClient.setQueryData(['event', event.id], event);
      return queryClient.invalidateQueries({ queryKey: ['events'] });
    },
  });
}

export function useDeleteEvent(id: string) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: () => api.delete(`/events/${id}`), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['events'] }) });
}
