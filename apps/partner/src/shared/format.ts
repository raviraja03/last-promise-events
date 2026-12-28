export { formatDate, formatMoney, formatTimestamp } from '@lp/utils';

/** Status wording from the vendor's side. */
const LABELS: Record<string, string> = {
  NEW: 'New', VIEWED: 'Viewed', RESPONDED: 'Replied', QUOTED: 'Quoted', BOOKED: 'Booked', DECLINED: 'Declined', WITHDRAWN: 'Withdrawn', CLOSED: 'Closed',
  DRAFT: 'Draft', SENT: 'With customer', ACCEPTED: 'Accepted', EXPIRED: 'Expired', SUPERSEDED: 'Replaced', PUBLISHED: 'Published',
  PENDING_VENDOR_CONFIRMATION: 'Needs confirming', CONFIRMED: 'Confirmed', COMPLETED: 'Completed', CANCELLED_BY_CONSUMER: 'Cancelled by customer', CANCELLED_BY_VENDOR: 'Cancelled by you',
  FIXED: 'Fixed price', STARTING_FROM: 'From', RANGE: 'Range', ON_REQUEST: 'Price on request',
  PER_EVENT: 'per event', PER_DAY: 'per day', PER_GUEST: 'per guest', PER_HOUR: 'per hour',
  UNVERIFIED: 'Not verified', PENDING: 'In review', VERIFIED: 'Verified', REJECTED: 'Not approved', RESUBMISSION_REQUIRED: 'Resubmit documents',
  OWNER: 'Owner', MANAGER: 'Manager', STAFF: 'Staff',
};

export const statusLabel = (status: string) => LABELS[status] ?? status.toLowerCase().replace(/_/g, ' ');

/** Badge tone for a status: green when settled, amber when you must act, red when stopped. */
export function statusTone(status: string): 'accent' | 'neutral' | 'success' | 'warning' | 'danger' {
  if (['CONFIRMED', 'BOOKED', 'ACCEPTED', 'COMPLETED', 'VERIFIED', 'PUBLISHED'].includes(status)) return 'success';
  if (['NEW', 'PENDING_VENDOR_CONFIRMATION', 'UNVERIFIED', 'RESUBMISSION_REQUIRED'].includes(status)) return 'warning';
  if (['CANCELLED_BY_CONSUMER', 'REJECTED'].includes(status)) return 'danger';
  if (['QUOTED', 'RESPONDED', 'SENT', 'PENDING'].includes(status)) return 'accent';
  return 'neutral';
}
