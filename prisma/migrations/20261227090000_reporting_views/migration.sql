-- Phase 10 (Admin/API track, D28): reporting indexes and read-only report views.
-- ADDITIVE ONLY: creates seven indexes and fourteen views. Changes no existing table, column, constraint
-- or row. Views hold no data; they are named SELECTs over existing tables.
-- PREPARED FOR REVIEW: not applied to any shared database. Apply only after the website owner's
-- review and a read-only `prisma migrate status` on the target (D5, RISK-G02). No production run.
-- On a large production table, build each index with CREATE INDEX CONCURRENTLY outside a transaction
-- instead (same name, same columns), then mark this migration applied (`prisma migrate resolve`).
--
-- Part 1 matches the @@index entries added to prisma/schema.prisma. Part 2 is hand-written: Prisma does
-- not model views, and the reports module (ADR-004: "the only module allowed to read across modules")
-- reads ONLY these report_* views, never the base tables.
--
-- D28.4: no view exposes a customer's name, e-mail address, phone number, address or free-text notes,
-- nor a staff member's e-mail, nor staff-written free text (titles, notes, descriptions), except the
-- names of catalogue events and event projects. test/reports.test.ts checks this through information_schema.

-- ─── Part 1: indexes ──────────────────────────────────────────────────────────────────────────────────

-- Recorded booking amounts by confirmation date; cancellations by cancellation date.
CREATE INDEX "ticket_orders_confirmed_idx" ON "ticket_orders"("confirmed_at");

CREATE INDEX "ticket_orders_cancelled_idx" ON "ticket_orders"("cancelled_at");

-- Revenue by capture date.
CREATE INDEX "payments_status_captured_idx" ON "payments"("status", "captured_at");

-- Leads by creation date.
CREATE INDEX "crm_leads_created_idx" ON "crm_leads"("created_at");

-- Follow-up performance by due date.
CREATE INDEX "crm_follow_ups_due_idx" ON "crm_follow_ups"("due_at");

-- Task completion by due date.
CREATE INDEX "project_tasks_due_idx" ON "project_tasks"("due_at");

-- Incidents by occurrence date.
CREATE INDEX "project_incidents_occurred_idx" ON "project_incidents"("occurred_at");

-- ─── Part 2: report views (read-only, no contact details) ──────────────────────────────────────────────

-- Staff names only (no e-mail, no security fields).
CREATE VIEW "report_staff" AS
SELECT s."id", s."full_name", s."status"
FROM "staff_accounts" s;

-- One row per catalogue event, with its ticket inventory totals.
CREATE VIEW "report_event_inventory" AS
SELECT
  e."id" AS "event_id",
  e."title",
  e."slug",
  e."city_id",
  c."name" AS "city_name",
  e."status",
  e."starts_at",
  e."capacity" AS "event_capacity",
  COALESCE(t."type_capacity", 0)::INTEGER AS "type_capacity",
  COALESCE(t."held", 0)::INTEGER AS "held_count",
  COALESCE(t."sold", 0)::INTEGER AS "sold_count"
FROM "catalogue_events" e
JOIN "cities" c ON c."id" = e."city_id"
LEFT JOIN (
  SELECT "event_id", SUM("capacity") AS "type_capacity", SUM("held_count") AS "held", SUM("sold_count") AS "sold"
  FROM "ticket_types"
  GROUP BY "event_id"
) t ON t."event_id" = e."id";

-- Ticket orders without the buyer's name, e-mail or phone. Cancelling a confirmed order clears
-- confirmed_at (CHECK ticket_orders_confirmed_check), so first_confirmed_at keeps the confirmation time
-- from the order's status history for cancelled orders (indexed by order).
CREATE VIEW "report_ticket_orders" AS
SELECT
  o."id",
  o."reference",
  o."event_id",
  e."city_id",
  e."title" AS "event_title",
  o."status",
  o."channel",
  o."ticket_count",
  o."subtotal_minor",
  o."fee_minor",
  o."tax_minor",
  o."total_minor",
  o."currency",
  o."pricing_provisional",
  o."created_by_staff_id",
  o."created_at",
  o."confirmed_at",
  CASE
    WHEN o."confirmed_at" IS NOT NULL THEN o."confirmed_at"
    WHEN o."status" = 'CANCELLED' THEN (
      SELECT MIN(h."created_at") FROM "ticket_order_status_history" h
      WHERE h."order_id" = o."id" AND h."to_status" = 'CONFIRMED'
    )
  END AS "first_confirmed_at",
  o."cancelled_at",
  o."expired_at"
FROM "ticket_orders" o
JOIN "catalogue_events" e ON e."id" = o."event_id";

-- Payments with their order's event and status. No provider payment IDs or customer details.
CREATE VIEW "report_payments" AS
SELECT
  p."id",
  p."order_id",
  p."order_reference",
  o."event_id",
  e."city_id",
  e."title" AS "event_title",
  o."status" AS "order_status",
  p."provider",
  p."amount_minor",
  p."currency",
  p."status",
  p."captured_at",
  p."created_at"
FROM "payments" p
JOIN "ticket_orders" o ON o."id" = p."order_id"
JOIN "catalogue_events" e ON e."id" = o."event_id";

-- Issued tickets without the holder's name or the QR token.
CREATE VIEW "report_tickets" AS
SELECT
  t."id",
  t."number",
  t."order_reference",
  t."event_id",
  e."city_id",
  t."ticket_type_name",
  t."status",
  t."issued_at",
  t."checked_in_at",
  t."cancelled_at"
FROM "tickets" t
JOIN "catalogue_events" e ON e."id" = t."event_id";

-- Reconciliation issues without provider payment IDs or free-text detail.
CREATE VIEW "report_reconciliation_issues" AS
SELECT r."id", r."kind", r."status", r."provider", r."order_reference", r."amount_minor", r."detected_at", r."resolved_at"
FROM "reconciliation_issues" r;

-- Website enquiries: reference, status, category and CRM source only (no customer details or notes).
-- event_enquiries is owned by the website; this view only reads it.
CREATE VIEW "report_enquiries" AS
SELECT
  q."id",
  q."enquiry_reference",
  q."status",
  q."service_category",
  COALESCE(c."source", 'WEBSITE') AS "source",
  c."assignee_id",
  c."lead_id",
  q."created_at"
FROM "event_enquiries" q
LEFT JOIN "enquiry_crm" c ON c."enquiry_id" = q."id";

-- Leads without the title, customer or requirements (titles often carry a customer's name).
CREATE VIEW "report_crm_leads" AS
SELECT
  l."id",
  l."stage",
  l."source",
  l."assignee_id",
  l."budget_minor",
  l."enquiry_id",
  l."won_at",
  l."lost_at",
  l."created_at",
  l."updated_at"
FROM "crm_leads" l;

-- Follow-ups without the title, notes, outcome or subject label.
CREATE VIEW "report_follow_ups" AS
SELECT f."id", f."subject_type", f."assignee_id", f."status", f."due_at", f."completed_at", f."created_at"
FROM "crm_follow_ups" f;

-- One row per event project, with its budget estimate and recorded (non-void) expenses.
CREATE VIEW "report_project_budgets" AS
SELECT
  p."id" AS "project_id",
  p."name",
  p."status",
  p."manager_id",
  p."starts_at",
  p."created_at",
  COALESCE(b."estimate", 0)::BIGINT AS "budget_minor",
  COALESCE(x."recorded", 0)::BIGINT AS "expenses_minor",
  COALESCE(x."count", 0)::INTEGER AS "expense_count"
FROM "event_projects" p
LEFT JOIN (
  SELECT "project_id", SUM("estimate_minor") AS "estimate" FROM "budget_lines" GROUP BY "project_id"
) b ON b."project_id" = p."id"
LEFT JOIN (
  SELECT "project_id", SUM("amount_minor") AS "recorded", COUNT(*) AS "count"
  FROM "project_expenses"
  WHERE "status" = 'RECORDED'
  GROUP BY "project_id"
) x ON x."project_id" = p."id";

-- Project tasks without the title or description (staff free text can carry customer details).
CREATE VIEW "report_project_tasks" AS
SELECT
  t."id",
  t."project_id",
  p."name" AS "project_name",
  t."status",
  t."priority",
  t."assignee_id",
  t."due_at",
  t."completed_at",
  t."created_at"
FROM "project_tasks" t
JOIN "event_projects" p ON p."id" = t."project_id";

-- Project expenses without the description, invoice reference or void reason.
CREATE VIEW "report_project_expenses" AS
SELECT
  x."id",
  x."project_id",
  p."name" AS "project_name",
  x."category",
  x."vendor_name",
  x."amount_minor",
  x."incurred_on",
  x."status",
  x."created_at"
FROM "project_expenses" x
JOIN "event_projects" p ON p."id" = x."project_id";

-- Incidents without the title, description, location or resolution text.
CREATE VIEW "report_project_incidents" AS
SELECT
  i."id",
  i."project_id",
  p."name" AS "project_name",
  i."category",
  i."severity",
  i."status",
  i."assignee_id",
  i."occurred_at",
  i."resolved_at"
FROM "project_incidents" i
JOIN "event_projects" p ON p."id" = i."project_id";

-- Staff activity: who did what, when (no before/after values, IP hash, user agent or reason).
CREATE VIEW "report_staff_activity" AS
SELECT a."id", a."actor_staff_id", a."action", a."target_type", a."outcome", a."occurred_at"
FROM "admin_audit_logs" a;
