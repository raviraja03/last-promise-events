// Public API of the users module. Other modules import from here only (ADR-004).
export {
  LOCKOUT_MINUTES,
  MAX_FAILED_LOGINS,
  normaliseEmail,
  publicStaff,
  StaffAccountsService,
  type StaffStatus,
} from "./staff-accounts.service.js";
export { StaffAdminService } from "./staff-admin.service.js";
export { UsersModule } from "./users.module.js";
