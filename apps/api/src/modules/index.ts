import type { Type } from "@nestjs/common";

import { AuditModule } from "./audit/index.js";
import { AuthModule } from "./auth/index.js";
import { BookingsModule } from "./bookings/index.js";
import { CatalogueModule } from "./catalogue/index.js";
import { CmsModule } from "./cms/index.js";
import { CrmModule } from "./crm/index.js";
import { EnquiriesModule } from "./enquiries/index.js";
import { EventsModule } from "./events/index.js";
import { HealthModule } from "./health/index.js";
import { MediaModule } from "./media/index.js";
import { NotificationsModule } from "./notifications/index.js";
import { OperationsModule } from "./operations/index.js";
import { PaymentsModule } from "./payments/index.js";
import { RbacModule } from "./rbac/index.js";
import { ReportsModule } from "./reports/index.js";
import { SettingsModule } from "./settings/index.js";
import { SupportModule } from "./support/index.js";
import { TicketsModule } from "./tickets/index.js";
import { UsersModule } from "./users/index.js";

/**
 * Every domain module of the modular monolith (ADR-004), keyed by its folder under src/modules.
 * A test checks this list against the folders, so a new module cannot be left unregistered.
 */
export const DOMAIN_MODULES: Readonly<Record<string, Type>> = {
  auth: AuthModule,
  users: UsersModule,
  rbac: RbacModule,
  events: EventsModule,
  catalogue: CatalogueModule,
  bookings: BookingsModule,
  payments: PaymentsModule,
  tickets: TicketsModule,
  enquiries: EnquiriesModule,
  crm: CrmModule,
  media: MediaModule,
  notifications: NotificationsModule,
  cms: CmsModule,
  support: SupportModule,
  operations: OperationsModule,
  reports: ReportsModule,
  audit: AuditModule,
  settings: SettingsModule,
  health: HealthModule,
};
