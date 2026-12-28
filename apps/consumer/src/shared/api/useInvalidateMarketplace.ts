import { useQueryClient } from '@tanstack/react-query';

/** Refreshes everything an enquiry, quotation or booking change can affect. */
export function useInvalidateMarketplace() {
  const queryClient = useQueryClient();
  return () => Promise.all(['enquiries', 'enquiry', 'quotation', 'bookings', 'booking', 'events', 'event', 'conversations', 'messages'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}
