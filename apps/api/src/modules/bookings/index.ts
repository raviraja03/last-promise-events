// Public API of the bookings module. Other modules import from here only (ADR-004).
export {
  AWAITING,
  BOOKING_STATUSES,
  type BookingStatus,
  MAX_TICKETS_PER_BOOKING,
  REFERENCE_PATTERN,
} from "./booking-rules.js";
export { BookingsModule } from "./bookings.module.js";
export { type BookingSupportContext, BookingsService } from "./bookings.service.js";
