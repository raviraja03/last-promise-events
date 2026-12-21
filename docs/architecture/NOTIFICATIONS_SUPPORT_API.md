# Notifications and customer support API (Phase 9, D27)

This is the reference for the notification engine and the customer support routes added in Phase 9. General conventions are in `API_DEVELOPMENT_GUIDE.md`: envelopes, error codes, pagination, validation and authentication. Bookings are in `BOOKINGS_PAYMENTS_API.md` and tickets in `TICKETING_CHECKIN_API.md`. Decisions and their reasons are in `DECISION_LOG.md` §12 (D27).

**Founder answers (2026-12-21):**

- **Queue:** every message and every attempt is a database row, and the database is the source of truth. BullMQ carries jobs when `REDIS_URL` is set; otherwise a poller inside the API does the same work.
- **E-mail:** a generic SMTP adapter. Credentials live only in the environment. The development outbox stays for development and tests.
- **SMS and push:** DLT registration is not done. SMS and push have provider ports with fake providers and stay switched off. The push contract below is for the mobile team. No FCM.
- **Event reminder:** one e-mail 24 hours before the start, switched off until the founder approves it.
- **Support:** staff record phone, e-mail and walk-in requests; buyers raise one from their booking link; the website has a rate-limited contact form. Priorities are Low, Normal, High and Urgent. Escalation to a supervisor is manual. No SLA timers until the founder sets targets.
- **Not included:** WhatsApp (not approved), inbound e-mail, real SMS or push sending.

## 1. How notifications work

1. A business module calls `NotificationsService.notify()` **inside its own transaction** (booking confirmed, booking cancelled, reconciliation issue opened, support reply…). For each channel whose template is switched on and whose address is valid, one `notification_messages` row is created with status `QUEUED`. If the transaction rolls back, no message exists.
2. A dedupe key per business event and channel (for example `booking.confirmed:<order>:EMAIL`) makes a repeat call create nothing, so a replayed webhook never sends twice.
3. The dispatcher finds due messages (`QUEUED` and due, or `SENDING` with an expired lease). With Redis it adds one BullMQ job per attempt (job ID `<message>-<attempt>`); without Redis it processes them itself every `NOTIFICATION_POLL_INTERVAL_SECONDS`.
4. Processing a message: check the template is still on (otherwise `CANCELLED`, `TEMPLATE_INACTIVE`); apply the rate limits (over a limit, the message simply waits); claim it with a version-conditional update (`SENDING`, 120-second lease, attempt + 1); open its sealed secrets; render the text; build its attachments; send.
5. The outcome is recorded in one transaction: `SENT`, or `QUEUED` again with exponential backoff for a temporary error, or `FAILED` for a permanent error or the last attempt. Each attempt is a `notification_attempts` row. Secrets are erased when the message becomes `SENT`, `FAILED` or `CANCELLED`.

**Workflows** (catalogue in `apps/api/src/modules/notifications/notification-catalog.ts`):

| Template | To | Sent when | Channels on today |
|---|---|---|---|
| `booking.confirmed` | Buyer | A booking is confirmed (free booking, or captured payment) | E-mail |
| `payment.captured` | Buyer | A paid booking's payment is captured | E-mail |
| `ticket.delivered` | Buyer | Tickets are issued; one QR code GIF per ticket attached | E-mail |
| `booking.cancelled` | Buyer | A booking is cancelled by the buyer or staff | E-mail |
| `ops.reconciliation_issue` | `NOTIFICATION_OPS_EMAIL` | Reconciliation or a webhook opens a payment issue | E-mail |
| `support.ticket_received` | Customer | A support request is created (with an e-mail address) | E-mail |
| `support.reply` | Customer | Staff reply to the customer | E-mail |
| `support.ticket_resolved` | Customer | Staff resolve the ticket | E-mail |
| `support.ticket_escalated` | Supervisor | A ticket is escalated to them | E-mail |
| `event.reminder` | Buyer | 24 hours before the event | Locked: founder approval |
| `refund.updated` | Buyer | A refund changes | Locked: D11 |
| `account.customer_sign_in_code` | Customer | Customer sign-in | Locked: D8 |
| `account.staff_invitation`, `account.staff_password_reset` | Staff | Phase 4 sends these directly | Locked: listed for completeness |

Every SMS template is locked until DLT registration (an active SMS template also needs its DLT template ID). Every push template is locked until the mobile app integration. Locked templates can be edited but not switched on (409 `WORKFLOW_NOT_READY`).

## 2. Routes

### 2.1 Staff: templates

| Method and path | Permission | What it does |
|---|---|---|
| `GET /api/v1/admin/notifications/templates` | `notifications.templates.read` | Every workflow × channel: name, audience, trigger, `active`, `locked` (the reason, or null), `customised`, `version`. |
| `GET /api/v1/admin/notifications/templates/{key}/{channel}` | `notifications.templates.read` | The current text, the built-in text, the variables (secret examples hidden) and a preview with example values. |
| `POST /api/v1/admin/notifications/templates/{key}/{channel}/preview` | `notifications.templates.read` | `{subject, body}`. Renders unsaved text with example values and lists what would be refused. Saves nothing. |
| `PUT /api/v1/admin/notifications/templates/{key}/{channel}` | `notifications.templates.manage` (high) | `{subject, body, active, dltTemplateId, version}`. `version` 0 means the built-in text. Refused: unknown `{{variables}}`, stray braces, secrets in the subject, a multi-line subject, over-long text (e-mail 200/5000, SMS 1000, push 65/240), switching on a locked workflow (409 `WORKFLOW_NOT_READY`), an active SMS without a DLT ID. Audited. |
| `POST /api/v1/admin/notifications/templates/{key}/{channel}/reset` | `notifications.templates.manage` (high) | `{version}`. Back to the built-in text. Audited. |

### 2.2 Staff: delivery

| Method and path | Permission | What it does |
|---|---|---|
| `GET /api/v1/admin/notifications/messages` | `notifications.logs.read` (high) | Paged log, newest first. Filters: `status`, `channel`, `templateKey`, `recipient` (exact address only), `sourceType`, `sourceId`. Addresses are masked. |
| `GET /api/v1/admin/notifications/messages/{id}` | `notifications.logs.read` (high) | One message: its non-secret values, the names of its secret values (never the values), whether secrets are still held, the attachment count and every attempt. |
| `GET /api/v1/admin/notifications/monitoring` | `notifications.logs.read` (high) | Last 24 hours: counts by status and channel, backlog, age of the oldest due message, attempt failure rate, top error codes, the queue in use (`poller` or `bullmq`) and the provider names. |
| `POST /api/v1/admin/notifications/messages/{id}/retry` | `notifications.manage` (high) | `{version}`. A `FAILED` or `CANCELLED` message is queued again with a fresh set of attempts. 409 `SECRETS_EXPIRED` when it held a secret that has been erased. Audited. |
| `POST /api/v1/admin/notifications/messages/retry-failed` | `notifications.manage` (high) | `{templateKey?}`. Up to 100 failed messages. Returns `{retried, skipped}`. Audited. |
| `POST /api/v1/admin/notifications/messages/{id}/cancel` | `notifications.manage` (high) | `{version, reason}`. `QUEUED` only. Audited. |

### 2.3 Customers: support (public, no staff session)

| Method and path | What it does |
|---|---|
| `POST /api/v1/public/support/tickets` | The contact form: `{name, email?, phone?, subject, category, message, website?}`. An e-mail or a phone is required; `website` is a honeypot and must be empty. Returns `{ticket, accessToken}` (201). The token is shown once and is never stored. 5 requests a minute per IP; 429 `RATE_LIMITED` after 5 requests an hour from the same e-mail or phone. |
| `POST /api/v1/public/support/bookings/{reference}/tickets` | `X-Booking-Token` required. `{subject, category, message}`. The buyer's name and contact details come from the booking, and the ticket is linked to it. Same limits. |
| `GET /api/v1/public/support/tickets/{number}` | `X-Support-Token` required (a wrong token answers 404, like an unknown number). Status, subject, resolution and the conversation, **without internal notes or staff names**. |
| `POST /api/v1/public/support/tickets/{number}/messages` | `X-Support-Token` required. `{message}` (201). A resolved ticket reopens; a closed one answers 409 `TICKET_CLOSED`. 10 a minute. |

Categories: `BOOKING`, `PAYMENT`, `TICKET`, `EVENT`, `ACCOUNT`, `OTHER`. Statuses: `NEW`, `OPEN`, `WAITING_ON_CUSTOMER`, `RESOLVED`, `CLOSED`.

### 2.4 Staff: support

| Method and path | Permission | What it does |
|---|---|---|
| `GET /api/v1/admin/support/tickets` | `support.tickets.read` | The inbox in the caller's scope. Filters: `q` (ticket number, booking reference, subject, customer name, exact e-mail), `status`, `priority`, `category`, `channel`, `assignee` (`me`, `unassigned` or a staff ID), `escalated`. Paged. |
| `GET /api/v1/admin/support/summary` | `support.tickets.read` | Open, mine, unassigned, escalated and urgent counts in scope. |
| `GET /api/v1/admin/support/assignees` | `support.tickets.manage`, `.escalate` or `.create` | Active staff to assign or escalate to. |
| `POST /api/v1/admin/support/tickets` | `support.tickets.create` | `{channel: PHONE/EMAIL/WALK_IN, name, email?, phone?, subject, category, priority, message, orderReference?, assigneeId?}`. Linking a booking by reference stores the link only; staff enter the customer's details themselves. The customer is e-mailed the ticket number when an e-mail is given. |
| `GET /api/v1/admin/support/tickets/{id}` | `support.tickets.read` | The ticket, the conversation with internal notes, the history, and the messages sent about it (masked). |
| `POST /api/v1/admin/support/tickets/{id}/replies` | `support.tickets.reply` | `{body, version}`. E-mailed to the customer and shown on their ticket page; the ticket waits on the customer. |
| `POST /api/v1/admin/support/tickets/{id}/notes` | `support.tickets.reply` | `{body}`. Internal: never shown or sent to the customer. |
| `PUT /api/v1/admin/support/tickets/{id}/assignee` | `support.tickets.manage` | `{assigneeId \| null, version}`. A new ticket becomes `OPEN` when assigned. |
| `PUT /api/v1/admin/support/tickets/{id}/status` | `support.tickets.manage` | `{status: OPEN/WAITING_ON_CUSTOMER, version}`. |
| `PUT /api/v1/admin/support/tickets/{id}/priority` | `support.tickets.manage` | `{priority, version, reason?}`. |
| `POST /api/v1/admin/support/tickets/{id}/escalate` | `support.tickets.escalate` | `{toStaffId, reason, version}`. Level + 1 (at most 5), assigned to the supervisor, priority at least High, the supervisor is e-mailed. Not to yourself. |
| `POST /api/v1/admin/support/tickets/{id}/resolve` | `support.tickets.manage` | `{resolution, version}`. The customer is e-mailed the resolution. |
| `POST /api/v1/admin/support/tickets/{id}/close` | `support.tickets.manage` | `{version}`. `RESOLVED` only. |
| `POST /api/v1/admin/support/tickets/{id}/reopen` | `support.tickets.manage` | `{reason, version}`. From `RESOLVED` or `CLOSED`. |

Every change checks the version (409 `STALE_VERSION`), writes a history row and is audited (`support.*`). **Scope:** GLOBAL covers every ticket; ASSIGNED_LEAD covers tickets assigned to the caller; OWNED_RECORD covers tickets the caller recorded. Out of scope answers 404. When an assignment or escalation moves a ticket out of the caller's scope, the reply is `{outOfScope: true, ticket: {id, number, status}}` instead of the ticket.

### 2.5 Changes to other modules

- **Bookings:** confirming a booking queues `booking.confirmed`, `ticket.delivered` and (when paid) `payment.captured`; cancelling queues `booking.cancelled`. All in the booking's transaction. The booking sweeper also queues `event.reminder`, which does nothing while that template is locked.
- **Tickets:** `issueForOrder` returns the tickets it issued. The module registers the `ticket-qr` attachment.
- **Payments:** opening a reconciliation issue queues `ops.reconciliation_issue` when `NOTIFICATION_OPS_EMAIL` is set.

## 3. Push contract for the mobile team (draft, not active)

Push is switched off until the mobile app integration and customer accounts (D8). This is what the API will send once it is switched on, for the mobile team to confirm:

- **Device token:** 16 to 255 printable ASCII characters (an FCM or APNs registration token). The API never stores it in logs; staff see it masked (first 6 and last 4 characters).
- **Registration:** not built yet. It needs a customer account (D8) and will be a customer-authenticated route that stores tokens per customer and device, with removal on sign-out and when the provider reports a token as invalid.
- **Payload:** `title` (at most 65 characters) and `body` (at most 240), rendered from the template's PUSH text. Proposed data fields: `template` (for example `booking.confirmed`) and, where relevant, the booking reference, so the app can open the right screen. No personal data beyond what the text shows; no secrets ever.
- **Workflows with push text today:** `booking.confirmed`, `ticket.delivered`, `event.reminder` (all locked).
- **Provider:** FCM was not chosen; `PUSH_PROVIDER=fake` is the only accepted value, and the fake provider refuses to run in production.

## 4. Admin panel

| Page | Permission | What it shows |
|---|---|---|
| `/notifications` | `notifications.logs.read` | Delivery log with filters, 24-hour monitoring and, with `notifications.manage`, retry of failed messages. |
| `/notifications/{id}` | `notifications.logs.read` | One message: delivery, values, attempts; retry or cancel with `notifications.manage`. |
| `/notifications/templates` | `notifications.templates.read` | Every workflow and channel: on, off or locked (with the reason). |
| `/notifications/templates/{key}/{channel}` | `notifications.templates.read` | Current and built-in text, variables, preview; preview and save with `notifications.templates.manage`. |
| `/support` | `support.tickets.read` | Inbox with views (open, mine, unassigned, escalated, all), filters and counts. |
| `/support/new` | `support.tickets.create` | Record a request taken by phone, e-mail or in person. |
| `/support/{id}` | `support.tickets.read` | Conversation, reply, internal note, assignment, status, priority, escalation, resolve, close, reopen, history and e-mails sent. |

## 5. Configuration

| Variable | Default | Meaning |
|---|---|---|
| `EMAIL_TRANSPORT` | `dev-outbox` | `smtp` sends through SMTP; `dev-outbox` keeps messages in memory (development and tests). |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM` | — / 587 / false | SMTP settings. `SMTP_HOST` and `EMAIL_FROM` are required with `smtp`. Without `SMTP_SECURE`, STARTTLS is required. **Secrets: environment only, never in Git or chat.** |
| `REDIS_URL` | unset | `redis://` or `rediss://`. Set: BullMQ carries jobs. Unset: the in-process poller. |
| `NOTIFICATION_POLL_INTERVAL_SECONDS` | 5 | How often due messages are looked for. 0 turns the poller off (tests). |
| `NOTIFICATION_MAX_ATTEMPTS` | 5 | Attempts per message (1–10). |
| `NOTIFICATION_RETRY_BASE_SECONDS` | 30 | Backoff base: base × 2^(attempt−1), at most one hour. |
| `NOTIFICATION_RATE_PER_MINUTE` | 60 | Sends per channel per minute per API process. |
| `NOTIFICATION_RECIPIENT_HOURLY_LIMIT` | 10 | Messages per address per hour. |
| `NOTIFICATION_OPS_EMAIL` | unset | Where operational alerts go. Unset: no alerts. |
| `SMS_PROVIDER`, `PUSH_PROVIDER` | `fake` | The only accepted value. The fakes refuse to send in production. |

## 6. Tables

| Table | Holds |
|---|---|
| `notification_templates` | Staff overrides of the built-in text: key, channel, subject, body, active, DLT template ID, version, who changed it. |
| `notification_messages` | One row per message per channel: template, channel, audience, recipient and its masked form, non-secret values, sealed secrets (only while queued or sending), attachment references, status, attempts, next attempt, lease, last error, provider and its message ID, dedupe key, source. |
| `notification_attempts` | One row per attempt: outcome (`SENT`, `RETRY`, `FAILED`), error code and message, duration. |
| `support_tickets` | The ticket: number, subject, category, priority, status, channel, customer name and contact, booking link, assignee, escalation, response and resolution times, who recorded it. |
| `support_ticket_messages` | Customer messages, public replies (with the e-mail that carried them) and internal notes. |
| `support_ticket_history` | Every creation, status, priority, assignment and escalation, with who (staff, customer or system) and why. |

CHECK constraints enforce every status, channel and kind; addresses (lower-case e-mail, E.164 phone); that secrets exist only while a message is queued or sending; timestamps matching their status; a resolution on every resolved ticket; staff authors on replies and notes only; and staff actors in history only with a staff ID.

## 7. Security review (Phase 9)

Checked against the Phase 9 prompt. Each point is covered by `apps/api/test/notifications-support.test.ts` unless marked otherwise.

| Area | Finding | Status |
|---|---|---|
| OTPs, tokens and passwords in logs | Secret values are sealed with AES-GCM bound to the message ID (a payload moved to another message does not open; tested) and erased when the message is final. The rendered text is never stored. Application logs carry message IDs, template keys, channels and error codes, never addresses or message text. Staff invitation and reset tokens are still sent directly by Phase 4 and never pass through the engine. | Pass |
| Personal data in logs and views | Addresses are masked in every staff view (tested); search needs the exact address. Message values (names, booking references, support text) are visible only with `notifications.logs.read` (high risk). | Pass |
| Template injection | Only declared variables are accepted; unknown names, stray braces and secrets in subjects are refused (tested). Values are inserted as text. E-mails are plain text, so values cannot inject HTML. Line breaks are removed from subject values, so they cannot add mail headers (tested). | Pass |
| Provider credentials | SMTP settings come from the environment only and are never returned by any route, logged or shown in monitoring (only the provider name). | Pass |
| Duplicate sends | Dedupe keys per event and channel; a replayed payment webhook queued nothing more (tested). A claim is version-conditional and BullMQ jobs carry only IDs, so a duplicate job does nothing. | Pass |
| Retries and failures | Temporary failures retry with backoff, permanent ones fail at once, and the last attempt fails (tested). Staff retry and cancel are audited (tested). | Pass |
| Access to communication records | Logs and monitoring need `notifications.logs.read`; a template reader gets 403 (tested). Support tickets are scoped (assigned, recorded or all; out of scope is 404, tested). Internal notes never reach the customer's view or e-mail (tested). | Pass |
| Customer ticket access | The access token is an HMAC (never stored); a wrong token answers 404, like an unknown number (tested). Buyers raise booking tickets only with the booking token (tested). | Pass |
| Spam through the contact form | Per-IP and per-contact limits and a honeypot (tested). No CAPTCHA (RISK-NS04). | Pass, with RISK-NS04 open |
| WhatsApp, SMS and push | No WhatsApp channel exists. SMS and push use fake providers that refuse to run in production and are locked (tested). | Pass |
| Not yet covered | BullMQ against a real Redis, a real SMTP provider, DLT registration, push registration, real-Postgres concurrency, e-mail deliverability (SPF, DKIM, DMARC). | Later (RISK-NS01 to NS03, NS05) |
