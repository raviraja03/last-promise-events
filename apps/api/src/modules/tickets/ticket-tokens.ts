import { createHash, createHmac } from "node:crypto";

import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import qrcode from "qrcode-generator";

import { APP_CONFIG, type AppConfig } from "../../config/index.js";
import { QR_PAYLOAD_PATTERN, QR_PREFIX } from "./ticket-rules.js";

/**
 * QR tokens (D26, RISK-QR01). A ticket's token is HMAC-SHA256(TICKET_QR_SECRET, id:version): 256 bits,
 * unguessable without the secret, never stored. The database keeps only SHA-256(token), unique, so a
 * scanned code is looked up by its hash and a leaked database gives no working codes. Reissuing bumps
 * the version, which changes the token and voids the old code.
 */
@Injectable()
export class TicketTokens implements OnModuleInit {
  private readonly logger = new Logger(TicketTokens.name);
  private readonly key: Buffer;
  private readonly ephemeral: boolean;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.key = Buffer.from(config.tickets.qrSecret, "utf8");
    this.ephemeral = config.tickets.ephemeralSecrets.length > 0;
  }

  onModuleInit(): void {
    if (this.ephemeral) {
      this.logger.warn(
        "Generated a per-process TICKET_QR_SECRET: ticket QR codes will stop working after a restart. Set it in .env (see .env.example).",
      );
    }
  }

  token(ticketId: string, version: number): string {
    return createHmac("sha256", this.key).update(`${ticketId}:${version}`).digest("base64url");
  }

  /** What the QR code holds. */
  payload(ticketId: string, version: number): string {
    return `${QR_PREFIX}${this.token(ticketId, version)}`;
  }

  hashOf(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  /** The stored hash for a ticket's current token. */
  hashFor(ticketId: string, version: number): string {
    return this.hashOf(this.token(ticketId, version));
  }

  /** The token in a scanned payload, or null when it is not one of ours. */
  tokenFromPayload(payload: string): string | null {
    return QR_PAYLOAD_PATTERN.exec(payload.trim())?.[1] ?? null;
  }
}

/**
 * The QR code as a standalone SVG: one path, no scripts, no style attributes (the admin panel's CSP
 * forbids inline styles). Error correction M survives a scuffed phone screen; a 4-module quiet zone.
 */
export function renderQrSvg(text: string): string {
  const code = qrcode(0, "M");
  code.addData(text, "Byte");
  code.make();
  const size = code.getModuleCount();
  const margin = 4;
  const full = size + margin * 2;
  let path = "";
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (code.isDark(row, col)) path += `M${col + margin} ${row + margin}h1v1h-1z`;
    }
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges" role="img" aria-label="Ticket QR code">` +
    `<rect width="${full}" height="${full}" fill="#ffffff"/><path fill="#000000" d="${path}"/></svg>`
  );
}
