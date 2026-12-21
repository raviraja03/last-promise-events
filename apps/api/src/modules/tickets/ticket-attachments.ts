import { Injectable, type OnModuleInit } from "@nestjs/common";

import { PrismaService } from "../../infrastructure/prisma/index.js";
import { NotificationAttachments } from "../notifications/index.js";
import { renderQrGif, TicketTokens } from "./ticket-tokens.js";

/**
 * Registers the "ticket-qr" attachment with the notifications module (D27): the e-mail that delivers a
 * booking's tickets carries one QR code per ticket. Resolved at send time, so a cancelled ticket sends
 * no code and a reissued one sends its new code.
 */
@Injectable()
export class TicketAttachments implements OnModuleInit {
  private readonly prisma: PrismaService;
  private readonly tokens: TicketTokens;
  private readonly attachments: NotificationAttachments;

  constructor(prisma: PrismaService, tokens: TicketTokens, attachments: NotificationAttachments) {
    this.prisma = prisma;
    this.tokens = tokens;
    this.attachments = attachments;
  }

  onModuleInit(): void {
    this.attachments.register("ticket-qr", async (ticketId) => {
      const ticket = await this.prisma.client.ticket.findUnique({
        where: { id: ticketId },
        select: { id: true, number: true, status: true, version: true },
      });
      if (!ticket || ticket.status === "CANCELLED") return null;
      return {
        filename: `${ticket.number}.gif`,
        contentType: "image/gif",
        content: renderQrGif(this.tokens.payload(ticket.id, ticket.version)),
      };
    });
  }
}
