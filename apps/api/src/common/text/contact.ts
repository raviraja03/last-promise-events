/**
 * Contact normalisation shared by the CRM (duplicate detection, D24.4) and bookings (one open booking per
 * buyer, D25). Pure functions.
 */

export const E164_PATTERN = /^\+[1-9][0-9]{7,14}$/;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * A phone as E.164. Indian numbers are often typed without the country code: a bare 10-digit number
 * starting 6-9 (or 0 then 6-9) gets +91. Anything else must already be E.164.
 */
export function normalisePhone(phone: string): string | null {
  const compact = phone.replace(/[\s().-]/g, "");
  if (E164_PATTERN.test(compact)) return compact;
  if (/^[6-9][0-9]{9}$/.test(compact)) return `+91${compact}`;
  if (/^0[6-9][0-9]{9}$/.test(compact)) return `+91${compact.slice(1)}`;
  return null;
}
