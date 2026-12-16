import { z } from 'zod';

import { contactMethods, emailSchema, fields, passwordSchema, phoneSchema } from './common';

export const appNames = ['CONSUMER', 'PARTNER'] as const;
export type AppName = (typeof appNames)[number];

export const registerSchema = z.strictObject({
  fullName: fields.trimmed(2, 160),
  email: emailSchema,
  password: passwordSchema,
  phone: phoneSchema.optional(),
  acceptTerms: z.literal(true, { error: 'Please accept the terms to continue.' }),
});

export const loginSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1, 'Enter your password.').max(128),
  app: z.enum(appNames),
  deviceName: z.string().trim().max(120).optional(),
  platform: z.enum(['ios', 'android', 'web']).optional(),
});

export const codeSchema = z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit code.');

export const verifyEmailSchema = z.strictObject({ email: emailSchema, code: codeSchema });
export const emailOnlySchema = z.strictObject({ email: emailSchema });
export const resetPasswordSchema = z.strictObject({ email: emailSchema, code: codeSchema, newPassword: passwordSchema });
export const changePasswordSchema = z.strictObject({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema });
export const deleteAccountSchema = z.strictObject({ password: z.string().min(1, 'Enter your password.').max(128) });

export const updateMeSchema = z.strictObject({
  fullName: fields.trimmed(2, 160).optional(),
  city: z.string().trim().max(120).optional(),
  phone: z.union([phoneSchema, z.literal('')]).optional(),
  preferredContactMethod: z.enum(contactMethods).optional(),
});

export const memberRoles = ['OWNER', 'MANAGER', 'STAFF'] as const;
export type MemberRole = (typeof memberRoles)[number];
export const verificationStatuses = ['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED', 'RESUBMISSION_REQUIRED'] as const;
export type VerificationStatus = (typeof verificationStatuses)[number];

export type Membership = {
  businessId: string;
  businessName: string;
  businessSlug: string;
  role: MemberRole;
  businessStatus: 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  verificationStatus: VerificationStatus;
  /** Derived on the server from the role; for display only. */
  permissions: string[];
};

export type Me = {
  id: string;
  email: string;
  emailVerified: boolean;
  platformRole: 'USER' | 'SUPPORT' | 'ADMIN';
  profile: { fullName: string; city: string | null; phone: string | null; preferredContactMethod: (typeof contactMethods)[number] };
  memberships: Membership[];
};

export type SessionResponse = { token: string; expiresAt: string; me: Me };

export type RegisterInput = z.input<typeof registerSchema>;
export type LoginInput = z.input<typeof loginSchema>;
