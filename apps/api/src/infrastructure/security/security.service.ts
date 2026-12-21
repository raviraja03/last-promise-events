import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";

import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { decrypt, encrypt } from "./cipher.js";
import { deriveKey, keyedHash } from "./tokens.js";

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

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.config = config;
    this.tokenKey = deriveKey(config.staffAuth.secret, "staff-token-hash");
    this.ipKey = deriveKey(config.staffAuth.secret, "ip-hash");
    this.replayKey = deriveKey(config.staffAuth.secret, "refresh-replay");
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
