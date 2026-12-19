import { Module } from "@nestjs/common";

/**
 * Enquiries: Event enquiries from the website; strangler port of the existing /api/enquiries route. Table ownership awaits P1-C5.
 *
 * Phase 3 (now): module boundary only. No routes, providers or table access yet.
 * Built in: execution-plan Phase 7.
 * Owns (future): event_enquiries (existing, website schema), enquiry_activity (existing).
 * Depends on (exported services only, ADR-004): crm.
 */
@Module({})
export class EnquiriesModule {}
