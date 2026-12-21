import { createHmac } from "node:crypto";

import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { decrypt, encrypt } from "./cipher.js";
import { constantTimeEqual, deriveKey, keyedHash } from "./tokens.js";

/**
 * Holds the derived keys. Every purpose gets its own sub-key, so a value hashed for one purpose can never
 * be replayed as another, and no raw secret is used directly.
 */
@Injectable()
export class SecurityService implements OnModuleInit {
  private readonly logger = new Logger(SecurityService.name);
  private readonly config: AppConfig;
  private readonly tokenKey: Buffer;
  private readonly ipKey: Buffer;
  private readonly replayKey: Buffer;
  private readonly bookingAccessKey: Buffer;
  private readonly supportAccessKey: Buffer;
  private readonly notificationKey: Buffer;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.config = config;
    this.tokenKey = deriveKey(config.staffAuth.secret, "staff-token-hash");
    this.ipKey = deriveKey(config.staffAuth.secret, "ip-hash");
    this.replayKey = deriveKey(config.staffAuth.secret, "refresh-replay");
    this.bookingAccessKey = deriveKey(config.staffAuth.secret, "booking-access");
    this.supportAccessKey = deriveKey(config.staffAuth.secret, "support-access");
    this.notificationKey = deriveKey(config.staffAuth.secret, "notification-secrets");
  }

  onModuleInit(): void {
    if (this.config.staffAuth.ephemeralSecrets.length > 0) {
      this.logger.warn(
        `Generated per-process secrets for ${this.config.staffAuth.ephemeralSecrets.join(", ")}: staff sessions and MFA enrolments will not survive a restart. Set them in .env (see .env.example).`,
      );
    }
  }

  /** Hash for storing and looking up tokens and one-time codes. */
  hashToken(token: string): string {
    return keyedHash(this.tokenKey, token);
  }

  /** Pseudonymous IP for audit and session records: comparable, not reversible without the secret. */
  hashIp(ip: string | undefined): string | null {
    return ip ? keyedHash(this.ipKey, ip) : null;
  }

  /**
   * The guest buyer's secret for one booking (D25): derived, never stored, so an idempotent replay of the
   * booking request can return it again. Shown once to the buyer; required to view or cancel the booking.
   */
  bookingAccessToken(orderId: string): string {
    return `lpbk_${createHmac("sha256", this.bookingAccessKey).update(orderId).digest("base64url")}`;
  }

  verifyBookingAccessToken(orderId: string, token: unknown): boolean {
    return typeof token === "string" && constantTimeEqual(this.bookingAccessToken(orderId), token);
  }

  /** The customer's secret for one support ticket (D27): derived like the booking token, never stored. */
  supportAccessToken(ticketId: string): string {
    return `lpsp_${createHmac("sha256", this.supportAccessKey).update(ticketId).digest("base64url")}`;
  }

  verifySupportAccessToken(ticketId: string, token: unknown): boolean {
    return typeof token === "string" && constantTimeEqual(this.supportAccessToken(ticketId), token);
  }

  /** Seals a notification's secret variables (one-time links, codes) to that message (D27). */
  sealNotificationSecrets(messageId: string, json: string): string {
    return encrypt(this.notificationKey, json, `notification:${messageId}`);
  }

  openNotificationSecrets(messageId: string, payload: string): string {
    return decrypt(this.notificationKey, payload, `notification:${messageId}`);
  }

  encryptMfaSecret(staffId: string, secret: string): string {
    return encrypt(this.config.staffAuth.mfaEncryptionKey, secret, `mfa:${staffId}`);
  }

  decryptMfaSecret(staffId: string, payload: string): string {
    return decrypt(this.config.staffAuth.mfaEncryptionKey, payload, `mfa:${staffId}`);
  }

  encryptReplay(sessionId: string, value: string): string {
    return encrypt(this.replayKey, value, `replay:${sessionId}`);
  }

  decryptReplay(sessionId: string, payload: string): string {
    return decrypt(this.replayKey, payload, `replay:${sessionId}`);
  }
}
