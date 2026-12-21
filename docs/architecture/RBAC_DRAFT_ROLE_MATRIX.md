# RBAC draft role matrix (D9): **DRAFT, NOT APPLIED**

**Status:** awaiting founder approval (decision D9). Nothing in this file is active.

Until it is approved, the nine role templates other than Super Admin have **no grants**. Anyone holding only those roles can sign in but can do nothing, which is deny by default.

## Scope of this draft

- It covers the permissions that exist today: the 12 staff, role and audit keys (Phase 4), and the 11 event catalogue, ticket configuration, media and CMS keys (Phase 5, D23).
- Other domain permissions are added with their modules in later phases, each with its own approval. These include bookings, payments, refunds, CRM and check-in.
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

The rows from `admin` · `events.read` down are the **Phase 5 proposal (D23)**: event catalogue, ticket configuration, media and CMS. No role other than Admin is proposed `events.archive` or `catalogue.manage`.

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
