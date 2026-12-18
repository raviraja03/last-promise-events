import type { BookingStatus, EnquiryView } from '@lp/contracts';

/** The customer journey, shown on enquiries so the next step is always clear. */
export const JOURNEY = [
  { label: 'Enquiry sent', detail: 'The vendor has your event details and message.' },
  { label: 'Vendor replies', detail: 'They usually reply in your conversation within a day or two.' },
  { label: 'Quotation received', detail: 'Review the items and total, then accept or decline.' },
  { label: 'Vendor confirms booking', detail: 'You accepted. The vendor now confirms the date.' },
  { label: 'Booked', detail: 'Payment and final details are arranged directly with the vendor.' },
] as const;

export function journeyStep(enquiry: Pick<EnquiryView, 'status' | 'quotations'>, bookingStatus?: BookingStatus | null) {
  // Past the last index: every step shows as done.
  if (bookingStatus === 'CONFIRMED' || bookingStatus === 'COMPLETED') return JOURNEY.length;
  switch (enquiry.status) {
    case 'NEW':
    case 'VIEWED': return 1;
    case 'RESPONDED': return 1;
    case 'QUOTED': return 2;
    case 'BOOKED': return bookingStatus && bookingStatus.startsWith('CANCELLED') ? -1 : 3;
    default: return -1;
  }
}

const HISTORY: Record<string, string> = {
  PENDING_VENDOR_CONFIRMATION: 'You accepted the quotation',
  CONFIRMED: 'Vendor confirmed the booking',
  COMPLETED: 'Event completed',
  CANCELLED_BY_CONSUMER: 'You cancelled the booking',
  CANCELLED_BY_VENDOR: 'Vendor cancelled the booking',
};
export const historyLabel = (status: string) => HISTORY[status] ?? status;
