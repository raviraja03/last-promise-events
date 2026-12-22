# RBAC draft role matrix (D9): **DRAFT, NOT APPLIED**

**Status:** awaiting founder approval (decision D9). Nothing in this file is active.

Until it is approved, the nine role templates other than Super Admin have **no grants**. Anyone holding only those roles can sign in but can do nothing, which is deny by default.

## Scope of this draft

- It covers the permissions that exist today: the 12 staff, role and audit keys (Phase 4), the 11 event catalogue, ticket configuration, media and CMS keys (Phase 5, D23), the 16 enquiry, CRM, proposal and operations keys (Phase 6, D24), the 5 bookings and payments keys (Phase 7, D25), the 6 tickets and check-in keys (Phase 8, D26), the 9 notifications and support keys (Phase 9, D27), and the 2 reports keys (Phase 10, D28).
- Other domain permissions are added with their modules in later phases, each with its own approval. These include bookings, payments, refunds and check-in.
- **No financial limits are proposed here**; none are invented.
- The data lives in `apps/api/src/cli/rbac-draft-matrix.ts`, and a test keeps that file and this table identical.

## How it would be applied (only after approval)

```
npm run build -w api
npm run seed:rbac-draft-matrix -w api                      # dry run: prints the changes
npm run seed:rbac-draft-matrix -w api -- --apply --approved-by="<name>" --decision="D9 <date>"
```

Applying it does four things:

- It replaces the grants of each listed template.
- It signs out every holder of a changed role (ADR-006 §7).
- It writes one audit record per role.
- It never touches `super_admin`, which holds every permission by its flag.

## Proposed grants

**Scope meanings:**

- **GLOBAL:** everywhere.
- **DEPARTMENT:** the staff member's assigned departments (`staff_access_scopes`).
- **CITY:** events in the staff member's assigned cities (`staff_access_scopes`).
- **EVENT:** only the events assigned to the staff member.
- **ASSIGNED_LEAD:** enquiries and leads assigned to the staff member, the proposals of those leads, and the customers who have such a lead.
- **OWNED_RECORD:** records the staff member owns: leads they created, customer profiles they own, their own follow-ups, and projects they manage or work on.

| Role | Permission | Scope |
|---|---|---|
| `admin` | `rbac.users.read` | GLOBAL |
| `admin` | `rbac.users.invite` | GLOBAL |
| `admin` | `rbac.users.manage` | GLOBAL |
| `admin` | `rbac.sessions.revoke` | GLOBAL |
| `admin` | `rbac.roles.read` | GLOBAL |
| `admin` | `rbac.roles.assign` | GLOBAL |
| `admin` | `rbac.scopes.manage` | GLOBAL |
| `admin` | `rbac.departments.manage` | GLOBAL |
| `admin` | `audit.read` | GLOBAL |
| `event_manager` | `rbac.users.read` | DEPARTMENT |
| `sales_manager` | `rbac.users.read` | DEPARTMENT |
| `finance_manager` | `rbac.users.read` | DEPARTMENT |
| `marketing_manager` | `rbac.users.read` | DEPARTMENT |
| `admin` | `events.read` | GLOBAL |
| `admin` | `events.create` | GLOBAL |
| `admin` | `events.update` | GLOBAL |
| `admin` | `events.publish` | GLOBAL |
| `admin` | `events.archive` | GLOBAL |
| `admin` | `tickets.manage` | GLOBAL |
| `admin` | `catalogue.manage` | GLOBAL |
| `admin` | `media.upload` | GLOBAL |
| `admin` | `cms.read` | GLOBAL |
| `admin` | `cms.manage` | GLOBAL |
| `admin` | `cms.publish` | GLOBAL |
| `event_manager` | `events.read` | CITY |
| `event_manager` | `events.create` | CITY |
| `event_manager` | `events.update` | CITY |
| `event_manager` | `events.publish` | CITY |
| `event_manager` | `tickets.manage` | CITY |
| `event_manager` | `media.upload` | GLOBAL |
| `sales_manager` | `events.read` | GLOBAL |
| `sales_executive` | `events.read` | GLOBAL |
| `finance_manager` | `events.read` | GLOBAL |
| `marketing_manager` | `events.read` | GLOBAL |
| `marketing_manager` | `media.upload` | GLOBAL |
| `marketing_manager` | `cms.read` | GLOBAL |
| `marketing_manager` | `cms.manage` | GLOBAL |
| `marketing_manager` | `cms.publish` | GLOBAL |
| `support_executive` | `events.read` | GLOBAL |
| `support_executive` | `cms.read` | GLOBAL |
| `check_in_staff` | `events.read` | EVENT |
| `viewer` | `events.read` | GLOBAL |
| `viewer` | `cms.read` | GLOBAL |
| `admin` | `enquiries.read` | GLOBAL |
| `admin` | `enquiries.manage` | GLOBAL |
| `admin` | `enquiries.assign` | GLOBAL |
| `admin` | `leads.read` | GLOBAL |
| `admin` | `leads.create` | GLOBAL |
| `admin` | `leads.update` | GLOBAL |
| `admin` | `leads.assign` | GLOBAL |
| `admin` | `customers.read` | GLOBAL |
| `admin` | `customers.manage` | GLOBAL |
| `admin` | `crm.tasks.manage` | GLOBAL |
| `admin` | `proposals.read` | GLOBAL |
| `admin` | `proposals.manage` | GLOBAL |
| `admin` | `proposals.send` | GLOBAL |
| `admin` | `operations.read` | GLOBAL |
| `admin` | `operations.manage` | GLOBAL |
| `admin` | `operations.incidents.report` | GLOBAL |
| `event_manager` | `operations.read` | GLOBAL |
| `event_manager` | `operations.manage` | OWNED_RECORD |
| `event_manager` | `operations.incidents.report` | GLOBAL |
| `sales_manager` | `enquiries.read` | GLOBAL |
| `sales_manager` | `enquiries.manage` | GLOBAL |
| `sales_manager` | `enquiries.assign` | GLOBAL |
| `sales_manager` | `leads.read` | GLOBAL |
| `sales_manager` | `leads.create` | GLOBAL |
| `sales_manager` | `leads.update` | GLOBAL |
| `sales_manager` | `leads.assign` | GLOBAL |
| `sales_manager` | `customers.read` | GLOBAL |
| `sales_manager` | `customers.manage` | GLOBAL |
| `sales_manager` | `crm.tasks.manage` | GLOBAL |
| `sales_manager` | `proposals.read` | GLOBAL |
| `sales_manager` | `proposals.manage` | GLOBAL |
| `sales_manager` | `proposals.send` | GLOBAL |
| `sales_manager` | `operations.read` | GLOBAL |
| `sales_executive` | `enquiries.read` | ASSIGNED_LEAD |
| `sales_executive` | `enquiries.manage` | ASSIGNED_LEAD |
| `sales_executive` | `leads.read` | ASSIGNED_LEAD |
| `sales_executive` | `leads.create` | GLOBAL |
| `sales_executive` | `leads.update` | ASSIGNED_LEAD |
| `sales_executive` | `customers.read` | ASSIGNED_LEAD |
| `sales_executive` | `customers.manage` | ASSIGNED_LEAD |
| `sales_executive` | `crm.tasks.manage` | OWNED_RECORD |
| `sales_executive` | `proposals.read` | ASSIGNED_LEAD |
| `sales_executive` | `proposals.manage` | ASSIGNED_LEAD |
| `sales_executive` | `proposals.send` | ASSIGNED_LEAD |
| `finance_manager` | `proposals.read` | GLOBAL |
| `finance_manager` | `operations.read` | GLOBAL |
| `support_executive` | `enquiries.read` | GLOBAL |
| `admin` | `bookings.read` | GLOBAL |
| `admin` | `bookings.create` | GLOBAL |
| `admin` | `bookings.manage` | GLOBAL |
| `admin` | `payments.read` | GLOBAL |
| `event_manager` | `bookings.read` | CITY |
| `event_manager` | `bookings.create` | CITY |
| `event_manager` | `bookings.manage` | CITY |
| `sales_manager` | `bookings.read` | GLOBAL |
| `sales_manager` | `bookings.create` | GLOBAL |
| `finance_manager` | `bookings.read` | GLOBAL |
| `finance_manager` | `payments.read` | GLOBAL |
| `finance_manager` | `payments.reconcile` | GLOBAL |
| `support_executive` | `bookings.read` | GLOBAL |
| `check_in_staff` | `bookings.read` | EVENT |
| `admin` | `tickets.read` | GLOBAL |
| `admin` | `tickets.qr.view` | GLOBAL |
| `admin` | `tickets.cancel` | GLOBAL |
| `admin` | `checkin.scan` | GLOBAL |
| `admin` | `checkin.undo` | GLOBAL |
| `admin` | `checkin.read` | GLOBAL |
| `event_manager` | `tickets.read` | CITY |
| `event_manager` | `tickets.qr.view` | CITY |
| `event_manager` | `tickets.cancel` | CITY |
| `event_manager` | `checkin.scan` | CITY |
| `event_manager` | `checkin.undo` | CITY |
| `event_manager` | `checkin.read` | CITY |
| `support_executive` | `tickets.read` | GLOBAL |
| `check_in_staff` | `tickets.read` | EVENT |
| `check_in_staff` | `checkin.scan` | EVENT |
| `admin` | `notifications.templates.read` | GLOBAL |
| `admin` | `notifications.templates.manage` | GLOBAL |
| `admin` | `notifications.logs.read` | GLOBAL |
| `admin` | `notifications.manage` | GLOBAL |
| `admin` | `support.tickets.read` | GLOBAL |
| `admin` | `support.tickets.create` | GLOBAL |
| `admin` | `support.tickets.reply` | GLOBAL |
| `admin` | `support.tickets.manage` | GLOBAL |
| `admin` | `support.tickets.escalate` | GLOBAL |
| `marketing_manager` | `notifications.templates.read` | GLOBAL |
| `support_executive` | `notifications.templates.read` | GLOBAL |
| `support_executive` | `support.tickets.read` | GLOBAL |
| `support_executive` | `support.tickets.create` | GLOBAL |
| `support_executive` | `support.tickets.reply` | ASSIGNED_LEAD |
| `support_executive` | `support.tickets.reply` | OWNED_RECORD |
| `support_executive` | `support.tickets.manage` | ASSIGNED_LEAD |
| `support_executive` | `support.tickets.manage` | OWNED_RECORD |
| `support_executive` | `support.tickets.escalate` | ASSIGNED_LEAD |
| `support_executive` | `support.tickets.escalate` | OWNED_RECORD |
| `admin` | `reports.read` | GLOBAL |
| `admin` | `reports.export` | GLOBAL |
| `event_manager` | `reports.read` | CITY |
| `event_manager` | `reports.export` | CITY |
| `sales_manager` | `reports.read` | GLOBAL |
| `sales_manager` | `reports.export` | GLOBAL |
| `finance_manager` | `reports.read` | GLOBAL |
| `finance_manager` | `reports.export` | GLOBAL |
| `marketing_manager` | `reports.read` | GLOBAL |

The rows from `admin` · `events.read` down are the **Phase 5 proposal (D23)**: event catalogue, ticket configuration, media and CMS. No role other than Admin is proposed `events.archive` or `catalogue.manage`.

The rows from `admin` · `enquiries.read` down are the **Phase 6 proposal (D24)**: enquiries, CRM, proposals and managed-event operations. A Sales Executive works only on the enquiries and leads assigned to them (ASSIGNED_LEAD) and their own follow-ups (OWNED_RECORD); a Sales Manager sees and assigns everything. Event Managers see every project and manage the ones they run or work on.

The rows from `admin` · `bookings.read` down are the **Phase 7 proposal (D25)**: ticket bookings and payments. Event Managers book, cancel and release holds for events in their cities; Sales Managers book on a buyer's behalf; Support and Check-in staff only read bookings (Check-in for their assigned events). Payment data is finance data: only Finance Managers reconcile (`payments.reconcile`, critical), and Admins only read payments. Finance Managers read bookings but cannot create or cancel them.

The rows from `admin` · `tickets.read` down are the **Phase 8 proposal (D26)**: issued tickets and gate check-in. Check-in staff scan tickets and see ticket details only for the events they are assigned to (EVENT scope); they cannot show QR codes, cancel or reissue tickets, undo an admission or read attendance reports. Event Managers run the gate for their cities: every ticket and check-in key at CITY scope, including the high-risk `tickets.qr.view`, `tickets.cancel` and `checkin.undo`. Support Executives read tickets to answer buyers but cannot show a QR code: buyers open their own tickets with their booking link.

The rows from `admin` · `notifications.templates.read` down are the **Phase 9 proposal (D27)**: notifications and customer support. Admins hold every notification and support key; they are the supervisors tickets are escalated to. Delivery logs (`notifications.logs.read`, high risk: they show masked addresses and message values) and retrying or cancelling messages (`notifications.manage`) stay with Admin. Support Executives see the whole support inbox and record requests, but reply to, change and escalate only the tickets assigned to them or that they recorded; an Admin assigns new tickets. Marketing and Support read templates (to know what customers receive) but only Admin edits them.

The rows from `admin` · `reports.read` down are the **Phase 10 proposal (D28)**: the dashboard, reports and CSV exports. `reports.read` follows the event scope (an Event Manager sees the events and bookings of their cities); CRM and operations reports need it at GLOBAL, finance figures also need `payments.read` (so only the Finance Manager sees money, plus Super Admin), and staff activity also needs `audit.read` (Super Admin only in this draft). `reports.export` (high risk, audited) goes to the roles that already see the records in those reports; no export carries a customer's name, e-mail or phone. The Marketing Manager sees the dashboard and event and booking reports but cannot export. Sales Executives, Support, Check-in Staff and Viewers get no reports: their own pages already show what they work on.

## Reserved for Super Admin in this draft

These are the critical permissions:

- `rbac.roles.manage`
- `rbac.overrides.manage`
- `rbac.users.mfa_reset`

MFA reset also requires the actor to be a Super Admin (ADR-006 §5), whatever their grants.

Because of the delegation ceiling, an Admin can assign only roles whose grants they hold themselves. They can never assign Super Admin.

## Questions for the founder

1. Should Admin hold `rbac.roles.manage`, or should role design stay with Super Admin?
2. Should managers see staff only in their own departments (as drafted), or everyone?
3. Should Finance Manager hold `audit.read`?
4. Phase 5: should Event Managers publish their own city's events (`events.publish` at CITY, as drafted), or only submit them for review by an Admin?
5. Phase 5: should Event Managers configure ticket prices (`tickets.manage`, a high-risk key), or should pricing stay with Admin and Finance?
6. Phase 5: should Marketing Manager publish CMS content directly (`cms.publish`, as drafted)?
7. Phase 5: should every role see the event catalogue (`events.read`), as drafted, so sales and support can answer customer questions?
8. Phase 6: should Sales Executives create leads directly (`leads.create`, as drafted), or only by converting enquiries assigned to them?
9. Phase 6: should Sales Executives send proposals (`proposals.send`, a high-risk key) without a manager's review, as drafted?
10. Phase 6: should Event Managers manage every project (`operations.manage` at GLOBAL), or only those they run or work on (OWNED_RECORD, as drafted)?
11. Phase 6: should Support Executives read every enquiry (`enquiries.read`, as drafted) to answer customer calls, and should Finance read proposals and project budgets (as drafted)?
12. Phase 7: should Sales Executives also book on a buyer's behalf (`bookings.create`; not drafted), and should Event Managers cancel bookings and issue complimentary tickets for their cities (`bookings.manage`, high risk, as drafted)?
13. Phase 7: should Admins read payments (`payments.read`, as drafted), or should payment data stay with Finance Managers only?
14. Phase 8: should Support Executives show a buyer's QR code (`tickets.qr.view`, high risk, audited; not drafted), or should buyers only use their own booking link?
15. Phase 8: should Check-in staff undo their own mistaken admissions (`checkin.undo`; not drafted), or should undo stay with Event Managers as drafted?
16. Phase 9: should Support Executives pick up and work any ticket (`support.tickets.reply`, `.manage` and `.escalate` at GLOBAL), or only those assigned to them or that they recorded, as drafted, with an Admin assigning new tickets?
17. Phase 9: who edits customer message templates (`notifications.templates.manage`, high risk): only Admin, as drafted, or also the Marketing Manager?
18. Phase 9: who are the supervisors support tickets are escalated to? The draft has no support-manager role, so escalation goes to Admins.
19. Phase 10: who may download CSV exports (`reports.export`, high risk)? The draft gives it to Admin, Sales Manager and Finance Manager (GLOBAL) and Event Manager (their cities), not to Marketing.
20. Phase 10: should Admins see finance figures in reports? They do not hold `payments.read` in this draft, so their dashboard has no revenue section.
21. Phase 10: should Viewers (read-only, MFA-exempt) see the dashboard? The draft says no, because reports aggregate CRM and booking data.
