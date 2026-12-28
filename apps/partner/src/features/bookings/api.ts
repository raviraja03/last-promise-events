import { useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';

import type { BookingAction, BookingView, Page } from '@lp/contracts';

import { businessKey, useBusinessId, useInvalidateBusiness } from '@/features/business/api';
import { api } from '@/shared/api/apiClient';

export function useBookings(filter: 'active' | 'all') {
  const id = useBusinessId();
  return useInfiniteQuery({
    queryKey: businessKey(id, 'bookings', filter),
    queryFn: ({ pageParam }) => api.get<Page<BookingView>>(`/businesses/${id}/bookings`, { active: filter === 'active' ? 'true' : undefined, cursor: pageParam, limit: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(id),
  });
}

export function useBooking(bookingId: string) {
  const id = useBusinessId();
  return useQuery({ queryKey: businessKey(id, 'booking', bookingId), queryFn: () => api.get<BookingView>(`/businesses/${id}/bookings/${bookingId}`), enabled: Boolean(id && bookingId) });
}

export function useBookingAction(bookingId: string) {
  const id = useBusinessId();
  const invalidate = useInvalidateBusiness();
  return useMutation({
    mutationFn: ({ action, reason }: { action: BookingAction; reason?: string }) => api.post<BookingView>(`/businesses/${id}/bookings/${bookingId}/${action}`, reason ? { reason } : {}),
    onSuccess: invalidate,
  });
}
