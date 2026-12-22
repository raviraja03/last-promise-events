# Release 1 E2E run 261222141344b9

API http://127.0.0.1:4100 · admin http://127.0.0.1:3111 · finished 2026-12-22T14:14:17.754Z

**78 passed, 0 failed, 1 skipped.**

| Area | Check | Result | Detail |
|---|---|---|---|
| Platform | liveness answers 200 with the success envelope and echoes X-Request-Id | PASS |  |
| Platform | readiness reports database, Redis and object storage up | PASS | checks: database, storage, redis |
| Platform | unknown routes answer the 404 error envelope | PASS |  |
| Platform | security headers are set (HSTS when behind TLS, no-sniff, frame denial) | PASS |  |
| Platform | Swagger UI is not served in staging/production | PASS |  |
| Platform | the dev outbox is unreachable through the network path | PASS |  |
| Staff login | an unknown e-mail and a wrong password both answer 401 INVALID_CREDENTIALS (no account enumeration) | PASS |  |
| Staff login | malformed input answers 422 VALIDATION_FAILED with field errors | PASS |  |
| Staff login | staff routes without a session answer 401 UNAUTHENTICATED | PASS |  |
| Staff login | Super Admin signs in (password, then MFA) | PASS |  |
| RBAC | creates one role per job with explicit grants (nothing granted by default) | PASS |  |
| RBAC | invites five staff; each accepts by e-mail link, sets a password and enrols MFA | PASS |  |
| RBAC | an invitation link works once | PASS |  |
| RBAC | the API refuses what a role does not grant (403 FORBIDDEN), independently of the website | PASS |  |
| RBAC | effective permissions match the grants | PASS |  |
| MFA | a wrong TOTP code is refused (401) and the right one is accepted | PASS |  |
| MFA | a recovery code signs in once and cannot be reused | PASS |  |
| MFA | refresh rotates the tokens; replaying an old refresh token after the 10 s grace revokes the session | PASS |  |
| Event creation | creates a city, a category and a venue | PASS |  |
| Event creation | uploads a cover image to object storage and reads it back | PASS |  |
| Event creation | refuses an upload that is not an image (422) | PASS |  |
| Event creation | refuses an event that ends before it starts (422) | PASS |  |
| Event creation | creates a draft event (gate opens 4 h before: it starts in 2 h) | PASS |  |
| Event creation | adds ticket types (General 50 seats, VIP 1 seat) | PASS |  |
| Event publishing | refuses to submit an incomplete event (no cover image) with the reasons | PASS |  |
| Event publishing | submits for review and publishes | PASS |  |
| Event publishing | a stale version is refused (409 CONFLICT, optimistic locking) | PASS |  |
| Event publishing | the published event is on the public API; a draft is not | PASS |  |
| Event publishing | staff without events.publish cannot publish (403) | PASS |  |
| Enquiry management | refuses an enquiry without consent (422 on consentToContact) | PASS |  |
| Enquiry management | records a phone enquiry, moves it NEW → CONTACTED → QUALIFIED | PASS |  |
| Enquiry management | a status move from a stale status is refused (409) | PASS |  |
| Enquiry management | the enquiry dashboard counts it | PASS |  |
| CRM | converts the enquiry into a lead with a new customer | PASS |  |
| CRM | moves the lead through the pipeline, records a requirement and drafts a proposal | PASS |  |
| CRM | moving to LOST without a reason is refused (422) | PASS |  |
| Booking | refuses a booking without an Idempotency-Key (400) | PASS |  |
| Booking | refuses more than the per-order limit (422) | PASS |  |
| Booking | holds 2 seats and creates a booking awaiting payment; a retry with the same key returns it | PASS |  |
| Booking | the last VIP seat sells once; the next buyer gets 409 SOLD_OUT | PASS |  |
| Booking | the buyer cancels an unpaid booking and the seat returns to sale | PASS |  |
| Booking | a booking is private: a wrong access token answers 404 | PASS |  |
| Booking | box office books on a buyer's behalf | PASS |  |
| Payment | a failed payment leaves the booking retryable (PAYMENT_FAILED) | PASS |  |
| Payment | a forged webhook (bad signature) is refused and changes nothing | PASS |  |
| Payment | retrying checkout and paying captures the payment and confirms the booking | PASS |  |
| Payment | finance sees the captured payment and the verified gateway event log | PASS |  |
| Payment | reconciliation runs and answers | PASS |  |
| Refund | cancelling a paid booking is refused with 409 REFUND_REQUIRED (refunds wait for D11) | PASS |  |
| Refund | refund processing (gateway refund, refund e-mail, refund in reports) | SKIP | Not built: D11 (fees, GST and refund policy, CA review) and D6 (gateway) are open; D25 excludes refunds. |
| Ticket generation | the confirmed booking has one ticket per seat, each with its own QR code | PASS |  |
| Ticket generation | tickets need the booking's access token (404 without) | PASS |  |
| Ticket generation | box office can list tickets and view a QR code (audited) | PASS |  |
| QR validation and check-in | a valid QR code admits once | PASS |  |
| QR validation and check-in | the same code again answers DUPLICATE | PASS |  |
| QR validation and check-in | a tampered code answers INVALID | PASS |  |
| QR validation and check-in | manual entry by ticket number admits the second ticket | PASS |  |
| QR validation and check-in | attendance shows 2 admitted; staff without checkin.scan are refused | PASS |  |
| Notifications | the buyer receives "booking.confirmed" through the worker and SMTP | PASS |  |
| Notifications | the buyer receives "payment.captured" through the worker and SMTP | PASS |  |
| Notifications | the buyer receives "ticket.delivered" through the worker and SMTP | PASS | 2 attachment(s) |
| Notifications | the notification log records the sends as SENT | PASS |  |
| Notifications | a template preview with an unknown variable reports the problem | PASS |  |
| Notifications | delivery monitoring answers | PASS |  |
| Support | the contact form refuses missing fields (422) | PASS |  |
| Support | a customer raises a request and is e-mailed a receipt | PASS |  |
| Support | an agent adds an internal note and replies; the customer is e-mailed the reply only | PASS |  |
| Support | the customer reads the conversation with the token; internal notes are never shown | PASS |  |
| Support | the agent resolves the request and the customer is told | PASS |  |
| Reports | the dashboard and the bookings report include today's confirmed booking | PASS |  |
| Reports | the finance report names refunds as not recorded (no invented figures) | PASS |  |
| Reports | a CSV export downloads without customer contact details | PASS |  |
| Reports | a range over 366 days is refused (422) | PASS |  |
| Audit | the audit log records the run's publishing and RBAC changes | PASS |  |
| Admin website | the sign-in page answers 200 with a nonce-based CSP and no-store caching | PASS |  |
| Admin website | pages redirect to sign-in without a session | PASS |  |
| Admin website | the Super Admin's pages render with live API data | PASS |  |
| Admin website | a page outside a role's permissions is refused (box office → reports) | PASS |  |
| Sign-out | signing out revokes the session immediately | PASS |  |
