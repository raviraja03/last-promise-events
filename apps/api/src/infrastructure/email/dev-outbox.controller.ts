import { Controller, Get } from "@nestjs/common";
import { ApiExcludeController } from "@nestjs/swagger";

import { Public } from "../../common/auth/index.js";
import { EmailService, type OutboxEntry } from "./email.service.js";

/**
 * DEVELOPMENT ONLY: lists emails "sent" to the in-memory outbox (invitation and password-reset links), so
 * they can be opened locally. Registered only when NODE_ENV is not production and EMAIL_TRANSPORT is
 * dev-outbox (EmailModule.register); it does not exist in a production build's routing table.
 */
@ApiExcludeController()
@Public()
@Controller({ path: "dev/outbox", version: "1" })
export class DevOutboxController {
  private readonly email: EmailService;

  constructor(email: EmailService) {
    this.email = email;
  }

  @Get()
  list(): readonly OutboxEntry[] {
    return this.email.devOutbox();
  }
}
