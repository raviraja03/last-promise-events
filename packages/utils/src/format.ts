/** `{ amountMinor }` in paise → `₹1,25,000`. Empty string when there is no amount. */
export function formatMoney(money: { amountMinor: number } | null | undefined) {
  if (!money) return '';
  const rupees = money.amountMinor / 100;
  const digits = Number.isInteger(rupees) ? 0 : 2;
  return `₹${rupees.toLocaleString('en-IN', { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;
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
