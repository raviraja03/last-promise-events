import { useMutation, useQuery } from '@tanstack/react-query';

import type { BookingView, Page } from '@lp/contracts';

import { useInvalidateMarketplace } from '@/shared/api/useInvalidateMarketplace';
import { api } from '@/shared/api/apiClient';

export const useBookings = (enabled = true) => useQuery({ queryKey: ['bookings'], queryFn: () => api.get<Page<BookingView>>('/bookings', { limit: 50 }).then((r) => r.items), enabled });
export const useBooking = (id: string) => useQuery({ queryKey: ['booking', id], queryFn: () => api.get<BookingView>(`/bookings/${id}`) });

export function useCancelBooking(id: string) {
  const invalidate = useInvalidateMarketplace();
  return useMutation({ mutationFn: (reason: string) => api.post<BookingView>(`/bookings/${id}/cancel`, { reason }), onSuccess: invalidate });
}

export function useSubmitReview(bookingId: string) {
  const invalidate = useInvalidateMarketplace();
  return useMutation({ mutationFn: (input: { rating: number; title?: string; body?: string }) => api.post<{ id: string; status: string }>(`/bookings/${bookingId}/review`, input), onSuccess: invalidate });
}
