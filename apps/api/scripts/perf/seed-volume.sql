-- Phase 11 (D29): a realistic data volume for performance measurement, written with set-based SQL.
-- DISPOSABLE DATABASES ONLY. It refuses to run unless the database is named lpe_qa* or lpe_perf*.
--
--   psql -v staff_id=<uuid of a staff account> -f seed-volume.sql <disposable database URL>
--
-- Volume: 6 cities, 200 events, 600 ticket types, 100,000 orders (80% confirmed, 8% cancelled unpaid,
-- 12% expired), 100,000 order items, 92,000 payments (80,000 captured, 12,000 never paid), 200,000 tickets (60% of past-event tickets checked
-- in, each with an ADMITTED check-in row), 30,000 CRM customers, 50,000 leads and 500,000 audit rows,
-- spread over the last 365 days. Every CHECK, unique and foreign-key constraint holds; inventory counters
-- are recomputed at the end so ticket_types.sold_count matches the tickets.

\set ON_ERROR_STOP on

DO $$
BEGIN
  IF current_database() !~ '^(lpe_qa|lpe_perf)' THEN
    RAISE EXCEPTION 'seed-volume.sql runs only on a disposable lpe_qa* or lpe_perf* database, not %', current_database();
  END IF;
END $$;

SELECT set_config('seed.staff_id', :'staff_id', false);

BEGIN;

-- Crockford base32, the alphabet booking references use (LPB-XXXXXXXX).
CREATE FUNCTION pg_temp.ref(n bigint) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT 'LPB-' || string_agg(substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', ((n >> (5 * (7 - k))) & 31)::int + 1, 1), '' ORDER BY k)
  FROM generate_series(0, 7) AS k
$$;

INSERT INTO cities (slug, name, state)
SELECT 'perf-city-' || c, 'Perf City ' || c, 'Rajasthan' FROM generate_series(1, 6) AS c;

INSERT INTO event_categories (slug, name)
SELECT 'perf-category-' || c, 'Perf Category ' || c FROM generate_series(1, 4) AS c;

CREATE TEMP TABLE perf_events AS
SELECT e AS n, gen_random_uuid() AS id,
       now() - interval '300 days' + (e * interval '36 hours') AS starts_at
FROM generate_series(1, 200) AS e;

INSERT INTO catalogue_events (id, slug, title, summary, category_id, city_id, status, starts_at, ends_at, published_at)
SELECT pe.id, 'perf-event-' || pe.n, 'Perf Event ' || pe.n, 'Seeded for performance measurement',
       (SELECT id FROM event_categories WHERE slug = 'perf-category-' || (1 + pe.n % 4)),
       (SELECT id FROM cities WHERE slug = 'perf-city-' || (1 + pe.n % 6)),
       'PUBLISHED', pe.starts_at, pe.starts_at + interval '4 hours', pe.starts_at - interval '60 days'
FROM perf_events pe;

CREATE TEMP TABLE perf_types AS
SELECT pe.n AS event_n, pe.id AS event_id, t.k, gen_random_uuid() AS id,
       (ARRAY['General', 'VIP', 'Early bird'])[t.k + 1] AS name,
       (ARRAY['GENERAL', 'VIP', 'EARLY_BIRD'])[t.k + 1] AS kind,
       (ARRAY[50000, 250000, 30000])[t.k + 1]::bigint AS price
FROM perf_events pe CROSS JOIN generate_series(0, 2) AS t(k);

INSERT INTO ticket_types (id, event_id, name, kind, price_minor, capacity, max_per_order, sort_order)
SELECT id, event_id, name, kind, price, 5000, 10, k FROM perf_types;

-- Orders: i % 50 in 0..39 confirmed, 40..43 cancelled before payment, 44..49 expired.
CREATE TEMP TABLE perf_orders AS
SELECT i, gen_random_uuid() AS id, pg_temp.ref(900000000 + i) AS reference,
       pt.event_id, pt.id AS type_id, pt.name AS type_name, pt.kind, pt.price,
       1 + i % 4 AS qty,
       CASE WHEN i % 50 < 40 THEN 'CONFIRMED' WHEN i % 50 < 44 THEN 'CANCELLED' ELSE 'EXPIRED' END AS status,
       now() - ((i::bigint * 7919) % 525600) * interval '1 minute' AS created_at,
       pe.starts_at
FROM generate_series(1, 100000) AS i
JOIN perf_types pt ON pt.event_n = 1 + i % 200 AND pt.k = i % 3
JOIN perf_events pe ON pe.n = pt.event_n;

INSERT INTO ticket_orders (id, reference, event_id, status, channel, buyer_name, buyer_email, buyer_email_normalized,
                           buyer_phone, idempotency_key_hash, request_hash, ticket_count, subtotal_minor, total_minor,
                           hold_expires_at, confirmed_at, cancelled_at, expired_at, cancel_reason, created_at, updated_at)
SELECT id, reference, event_id, status, 'WEB', 'Perf Buyer ' || i, 'buyer' || i || '@perf.example',
       'buyer' || i || '@perf.example', '+9190' || lpad(i::text, 8, '0'),
       encode(sha256(convert_to('idem-' || i, 'UTF8')), 'hex'), encode(sha256(convert_to('req-' || i, 'UTF8')), 'hex'),
       qty, price * qty, price * qty, created_at + interval '15 minutes',
       CASE WHEN status = 'CONFIRMED' THEN created_at + interval '2 minutes' END,
       CASE WHEN status = 'CANCELLED' THEN created_at + interval '5 minutes' END,
       CASE WHEN status = 'EXPIRED' THEN created_at + interval '15 minutes' END,
       CASE WHEN status = 'CANCELLED' THEN 'Buyer cancelled before paying' END,
       created_at, created_at + interval '15 minutes'
FROM perf_orders;

INSERT INTO ticket_order_items (order_id, ticket_type_id, ticket_type_name, ticket_kind, unit_price_minor, quantity, line_total_minor)
SELECT id, type_id, type_name, kind, price, qty, price * qty FROM perf_orders;

INSERT INTO payments (order_id, order_reference, provider, provider_order_id, amount_minor, status, provider_payment_id, captured_at, created_at, updated_at)
SELECT id, reference, 'fake', 'perf_order_' || i, price * qty,
       CASE WHEN status = 'CONFIRMED' THEN 'CAPTURED' ELSE 'CREATED' END,
       CASE WHEN status = 'CONFIRMED' THEN 'perf_pay_' || i END,
       CASE WHEN status = 'CONFIRMED' THEN created_at + interval '2 minutes' END,
       created_at, created_at + interval '2 minutes'
FROM perf_orders WHERE status IN ('CONFIRMED', 'EXPIRED');

INSERT INTO tickets (number, order_id, order_reference, event_id, ticket_type_id, ticket_type_name, holder_name, status,
                     token_hash, issued_at, checked_in_at, checked_in_by_id, created_at, updated_at)
SELECT o.reference || '-' || lpad(n::text, 2, '0'), o.id, o.reference, o.event_id, o.type_id, o.type_name,
       'Perf Buyer ' || o.i,
       CASE WHEN o.starts_at < now() AND (o.i + n) % 10 < 6 THEN 'CHECKED_IN' ELSE 'VALID' END,
       encode(sha256(convert_to('ticket-' || o.reference || '-' || n, 'UTF8')), 'hex'),
       o.created_at + interval '2 minutes',
       CASE WHEN o.starts_at < now() AND (o.i + n) % 10 < 6 THEN o.starts_at + (n * interval '1 minute') END,
       CASE WHEN o.starts_at < now() AND (o.i + n) % 10 < 6 THEN current_setting('seed.staff_id')::uuid END,
       o.created_at + interval '2 minutes', o.created_at + interval '2 minutes'
FROM perf_orders o CROSS JOIN LATERAL generate_series(1, o.qty) AS n
WHERE o.status = 'CONFIRMED';

INSERT INTO check_ins (ticket_id, event_id, staff_id, result, method, created_at)
SELECT id, event_id, checked_in_by_id, 'ADMITTED', 'SCAN', checked_in_at FROM tickets WHERE status = 'CHECKED_IN' AND number LIKE 'LPB-%';

UPDATE ticket_types tt SET sold_count = s.sold
FROM (SELECT ticket_type_id, count(*)::int AS sold FROM tickets GROUP BY ticket_type_id) s
WHERE s.ticket_type_id = tt.id;

INSERT INTO crm_customers (id, full_name, phone, city, created_at, updated_at)
SELECT gen_random_uuid(), 'Perf Customer ' || c, '+9180' || lpad(c::text, 8, '0'), 'Perf City ' || (1 + c % 6),
       now() - ((c::bigint * 104729) % 525600) * interval '1 minute', now() - ((c::bigint * 104729) % 525600) * interval '1 minute'
FROM generate_series(1, 30000) AS c;

CREATE TEMP TABLE perf_customers AS SELECT row_number() OVER (ORDER BY id) AS n, id FROM crm_customers;

INSERT INTO crm_leads (title, customer_id, stage, source, event_type, event_date, city, guest_count, budget_minor,
                       lost_reason, won_at, lost_at, created_at, updated_at)
SELECT 'Perf lead ' || l, pc.id,
       (ARRAY['NEW', 'CONTACTED', 'QUALIFIED', 'PROPOSAL', 'NEGOTIATION', 'WON', 'LOST'])[1 + l % 7],
       (ARRAY['WEBSITE', 'PHONE', 'EMAIL', 'REFERRAL'])[1 + l % 4],
       'Wedding', (now() + (l % 300) * interval '1 day')::date, 'Perf City ' || (1 + l % 6), 50 + l % 400,
       (100000 + (l % 50) * 50000)::bigint * 100,
       CASE WHEN l % 7 = 6 THEN 'Chose another planner' END,
       CASE WHEN l % 7 = 5 THEN now() - ((l::bigint * 7919) % 525600) * interval '1 minute' + interval '10 days' END,
       CASE WHEN l % 7 = 6 THEN now() - ((l::bigint * 7919) % 525600) * interval '1 minute' + interval '10 days' END,
       now() - ((l::bigint * 7919) % 525600) * interval '1 minute', now() - ((l::bigint * 7919) % 525600) * interval '1 minute'
FROM generate_series(1, 50000) AS l
JOIN perf_customers pc ON pc.n = 1 + l % 30000;

INSERT INTO admin_audit_logs (occurred_at, actor_staff_id, actor_role_keys, action, permission_key, target_type, target_id, outcome, request_id)
SELECT now() - ((a::bigint * 6151) % 525600) * interval '1 minute', current_setting('seed.staff_id')::uuid, ARRAY['super_admin'],
       (ARRAY['booking.created', 'crm.lead.updated', 'catalogue.event.updated', 'report.exported', 'staff.updated'])[1 + a % 5],
       (ARRAY['bookings.create', 'crm.leads.manage', 'catalogue.events.manage', 'reports.export', 'staff.manage'])[1 + a % 5],
       (ARRAY['ticket_order', 'crm_lead', 'catalogue_event', 'report', 'staff_account'])[1 + a % 5],
       'perf-' || a, CASE WHEN a % 20 = 0 THEN 'DENIED' ELSE 'SUCCESS' END, 'perf-request-' || a
FROM generate_series(1, 500000) AS a;

COMMIT;

ANALYZE;
