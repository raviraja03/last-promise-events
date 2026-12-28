export { formatDate, formatMoney, formatTimestamp } from '@lp/utils';

const LABELS: Record<string, string> = {
  NEW: 'Sent', VIEWED: 'Seen', RESPONDED: 'Replied', QUOTED: 'Quoted', BOOKED: 'Booked', DECLINED: 'Declined', WITHDRAWN: 'Withdrawn', CLOSED: 'Closed',
  SENT: 'Awaiting you', ACCEPTED: 'Accepted', EXPIRED: 'Expired', SUPERSEDED: 'Replaced', DRAFT: 'Draft',
  PENDING_VENDOR_CONFIRMATION: 'Awaiting vendor', CONFIRMED: 'Confirmed', COMPLETED: 'Completed', CANCELLED_BY_CONSUMER: 'Cancelled by you', CANCELLED_BY_VENDOR: 'Cancelled by vendor',
  PLANNING: 'Planning', CANCELLED: 'Cancelled',
  FIXED: 'Fixed price', STARTING_FROM: 'From', RANGE: 'Range', ON_REQUEST: 'Price on request',
  PER_EVENT: 'per event', PER_DAY: 'per day', PER_GUEST: 'per guest', PER_HOUR: 'per hour',
};

export const statusLabel = (status: string) => LABELS[status] ?? status.toLowerCase().replace(/_/g, ' ');

/** Badge tone for a status: green when settled, amber when someone must act, red when stopped. */
export function statusTone(status: string): 'accent' | 'neutral' | 'success' | 'warning' | 'danger' {
  if (['CONFIRMED', 'BOOKED', 'ACCEPTED', 'COMPLETED'].includes(status)) return 'success';
  if (['SENT', 'PENDING_VENDOR_CONFIRMATION'].includes(status)) return 'warning';
  if (['DECLINED', 'CANCELLED_BY_VENDOR'].includes(status)) return 'danger';
  if (['QUOTED', 'RESPONDED'].includes(status)) return 'accent';
  return 'neutral';
}
