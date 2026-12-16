import { z } from 'zod';

const trimmed = (min: number, max: number) => z.string().trim().min(min).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional().transform((value) => value || undefined);

export const fields = { trimmed, optionalText };

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.').max(320));

/** International format, same rule as the website enquiry form. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/[\s().-]/g, ''))
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use an international number with country code, for example +91 98765 43210.'));

export const passwordSchema = z
  .string()
  .min(12, 'Use at least 12 characters.')
  .max(128, 'Use at most 128 characters.');

export const isoDateSchema = z.iso.date();

/** The website's budget ranges (src/features/enquiries/schema.ts). */
export const budgetRanges = ['under-10-lakh', '10-25-lakh', '25-50-lakh', '50-lakh-1-crore', 'over-1-crore', 'undecided'] as const;
export const budgetRangeLabels: Record<(typeof budgetRanges)[number], string> = {
  'under-10-lakh': 'Under ₹10 lakh',
  '10-25-lakh': '₹10–25 lakh',
  '25-50-lakh': '₹25–50 lakh',
  '50-lakh-1-crore': '₹50 lakh–1 crore',
  'over-1-crore': 'Over ₹1 crore',
  undecided: 'Not decided yet',
};
export const contactMethods = ['email', 'phone', 'whatsapp'] as const;

export type Money = { amountMinor: number; currency: string };
export type Page<T> = { items: T[]; nextCursor: string | null };

export const pageQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().max(200).optional(),
});
