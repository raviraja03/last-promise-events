-- Phase 11 (Admin/API track, D29): two indexes found by the Phase 11 performance measurement.
-- Additive only: CREATE INDEX, no table or data change. On a production-sized table run it in a quiet
-- period or rewrite each statement as CREATE INDEX CONCURRENTLY outside a transaction (see the report).

-- The admin payments list sorts by newest first; page 1 read and sorted the whole table (1.0 s at 92,000
-- payments). Also serves the finance report's "payments started in the range" figure.
CREATE INDEX "payments_created_idx" ON "payments"("created_at" DESC, "id" DESC);

-- The admin tickets list sorts by newest issue first; page 1 read and sorted every ticket (0.4 s at 200,000).
CREATE INDEX "tickets_issued_idx" ON "tickets"("issued_at" DESC, "number");
