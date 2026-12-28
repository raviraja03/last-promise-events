import type { Money } from '@lp/contracts';

export function formatMoney(money: Money | null | undefined) {
  if (!money) return '';
  const rupees = money.amountMinor / 100;
  return `₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: Number.isInteger(rupees) ? 0 : 2, minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2 })}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2027-02-14` → `14 Feb 2027` (date-only values, no timezone shift). */
export function formatDate(iso: string | null | undefined) {
  if (!iso) return 'Date to be decided';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}

export function formatTimestamp(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  if (date.toDateString() === today.toDateString()) return time;
  return `${date.getDate()} ${MONTHS[date.getMonth()]}, ${time}`;
}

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
