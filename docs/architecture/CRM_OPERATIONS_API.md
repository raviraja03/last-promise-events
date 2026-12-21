# Enquiries, CRM and event operations API (Phase 6, D24)

This is the reference for the staff routes added in Phase 6. General conventions are in `API_DEVELOPMENT_GUIDE.md`: envelopes, error codes, pagination, validation and authentication. Decisions and their reasons are in `DECISION_LOG.md` §8 (D24).

**Not included:** payment processing, customer-facing proposal links, discount approval, and any change to the website's enquiry form. Budgets and expenses are records only.

## 1. The flow

1. **Enquiry.** A website enquiry arrives as before, through the website's existing route into `event_enquiries`, which is unchanged. Staff record phone, e-mail, WhatsApp, walk-in and referral enquiries in the same table through `POST /admin/enquiries`. Triage data (priority, source, assignment and version) lives in the side table `enquiry_crm`, created on first write.
2. **Lead.** `POST /admin/enquiries/:id/convert` creates a lead at stage QUALIFIED, linked to a new or an existing customer profile. From then on the enquiry's status follows the lead's stage (§3).
3. **Pipeline.** NEW → CONTACTED → QUALIFIED → PROPOSAL → NEGOTIATION → WON or LOST. Open stages move freely. LOST needs a reason and can be reopened. WON is final.
4. **Proposal.** Drafts are numbered per lead. Line items are in paise, with a tax rate per line in basis points. The server computes the totals. Marking a proposal sent snapshots a revision and moves an earlier-stage lead to PROPOSAL. Staff record acceptance or rejection.
5. **Project.** A WON lead becomes one managed-event project, with a team, tasks, a run sheet, budget lines, expenses and incidents.

Notes, follow-ups and private files attach to records through one shared set of routes (§2.5). Notes go on enquiries, leads, customers and projects; follow-ups on enquiries and leads; files on enquiries, leads and projects.

## 2. Routes

Every route needs a staff session (bearer token). The API checks the permission on every call. A record outside the caller's scope answers **404**.

### 2.1 Enquiries

| Method | Path | Permission | What it does |
|---|---|---|---|
| GET | `/api/v1/admin/enquiries` | `enquiries.read` | Enquiries in the caller's scope (website and staff-taken), newest first |
| GET | `/api/v1/admin/enquiries/dashboard` | `enquiries.read` | Enquiry counts by status and source, unassigned, new this week, follow-ups |
| POST | `/api/v1/admin/enquiries` | `enquiries.manage` | Record an enquiry taken by phone, e-mail, WhatsApp, in person or by referral |
| GET | `/api/v1/admin/enquiries/:id` | `enquiries.read` | An enquiry with its triage data and the status moves allowed now |
| GET | `/api/v1/admin/enquiries/:id/activity` | `enquiries.read` | Audit history plus the website's legacy status trail |
| PATCH | `/api/v1/admin/enquiries/:id` | `enquiries.manage` | Change priority, source and source detail (send the version you edited) |
| POST | `/api/v1/admin/enquiries/:id/assign` | `enquiries.assign` | Assign the enquiry to an active staff member, or unassign it |
| POST | `/api/v1/admin/enquiries/:id/status` | `enquiries.manage` | Move the enquiry's status (send the status you saw; LOST needs a reason) |
| POST | `/api/v1/admin/enquiries/:id/convert` | `enquiries.manage` and `leads.create` | Convert the enquiry into a lead, linked to a new or existing customer profile |

### 2.2 Customers

| Method | Path | Permission | What it does |
|---|---|---|---|
| GET | `/api/v1/admin/customers` | `customers.read` | Customer profiles in the caller's scope (search name, company, e-mail, phone, city) |
| GET | `/api/v1/admin/customers/duplicates` | `customers.read` | Active profiles sharing an e-mail or phone (others are counted, not shown) |
| POST | `/api/v1/admin/customers` | `customers.manage` | Create a customer profile (409 POSSIBLE_DUPLICATE unless allowDuplicate) |
| GET | `/api/v1/admin/customers/:id` | `customers.read` | A customer with the leads the caller can see and the interaction history |
| PATCH | `/api/v1/admin/customers/:id` | `customers.manage` | Edit a customer profile (send the version you edited) |
| POST | `/api/v1/admin/customers/:id/interactions` | `customers.manage` | Log a call, e-mail, meeting, message or site visit |
| POST | `/api/v1/admin/customers/:id/merge` | `customers.manage` | Merge a duplicate profile into this one (moves its leads, interactions and notes) |
| GET | `/api/v1/admin/customers/:id/activity` | `customers.read` | Audit history of a customer profile |

### 2.3 Leads

| Method | Path | Permission | What it does |
|---|---|---|---|
| GET | `/api/v1/admin/leads` | `leads.read` | Leads in the caller's scope (filters: stage, source, assignee, customer, text) |
| GET | `/api/v1/admin/leads/board` | `leads.read` | The pipeline board: a column per stage (closed leads from the last 30 days) |
| POST | `/api/v1/admin/leads` | `leads.create` | Create a lead for an existing customer or a new one (assigned to you by default) |
| GET | `/api/v1/admin/leads/:id` | `leads.read` | A lead with its customer, requirements, stage history and proposals |
| PATCH | `/api/v1/admin/leads/:id` | `leads.update` | Edit a lead's details (send the version you edited) |
| POST | `/api/v1/admin/leads/:id/assign` | `leads.assign` | Assign the lead to an active staff member, or unassign it |
| POST | `/api/v1/admin/leads/:id/stage` | `leads.update` | Move the lead to a pipeline stage (LOST and reopening need a reason; WON is final) |
| POST | `/api/v1/admin/leads/:id/requirements` | `leads.update` | Record an event requirement for the lead |
| PATCH | `/api/v1/admin/leads/:id/requirements/:requirementId` | `leads.update` | Edit a requirement |
| DELETE | `/api/v1/admin/leads/:id/requirements/:requirementId` | `leads.update` | Remove a requirement |
| GET | `/api/v1/admin/leads/:id/activity` | `leads.read` | Audit history of a lead (including its proposals, notes, files and follow-ups) |
| POST | `/api/v1/admin/leads/:id/proposals` | `proposals.manage` | Draft a proposal for the lead (numbered per lead) |

### 2.4 Proposals

| Method | Path | Permission | What it does |
|---|---|---|---|
| GET | `/api/v1/admin/proposals` | `proposals.read` | Proposals for leads in the caller's scope |
| GET | `/api/v1/admin/proposals/:id` | `proposals.read` | A proposal with items, totals and sent revisions |
| PATCH | `/api/v1/admin/proposals/:id` | `proposals.manage` | Edit a draft's title, validity, introduction and terms |
| PUT | `/api/v1/admin/proposals/:id/items` | `proposals.manage` | Replace a draft's line items (totals are computed by the server) |
| POST | `/api/v1/admin/proposals/:id/send` | `proposals.send` | Mark the draft sent (freezes a revision; no e-mail is sent by the system) |
| POST | `/api/v1/admin/proposals/:id/decision` | `proposals.send` | Record the customer's acceptance or rejection of a sent proposal |
| POST | `/api/v1/admin/proposals/:id/revise` | `proposals.manage` | Start a new draft revision of a sent or rejected proposal |
| POST | `/api/v1/admin/proposals/:id/withdraw` | `proposals.manage` | Withdraw a draft or sent proposal |

### 2.5 Notes, follow-ups and files

| Method | Path | Permission | What it does |
|---|---|---|---|
| GET | `/api/v1/admin/crm/assignees` | `enquiries.assign` or `leads.assign` or `crm.tasks.manage` or `operations.manage` | Active staff to assign enquiries, leads, follow-ups and project work to |
| GET | `/api/v1/admin/crm/notes` | ...SUBJECT_READ | Internal notes on an enquiry, lead, customer or project (newest first) |
| POST | `/api/v1/admin/crm/notes` | ...SUBJECT_WRITE | Add an internal note (append-only; never shown to customers) |
| GET | `/api/v1/admin/crm/follow-ups` | `crm.tasks.manage` | The follow-up calendar (OWNED_RECORD scope: your own follow-ups) |
| GET | `/api/v1/admin/crm/follow-ups/for` | ...SUBJECT_READ | Follow-ups on one enquiry or lead |
| POST | `/api/v1/admin/crm/follow-ups` | `crm.tasks.manage` | Schedule a follow-up on an enquiry or lead (for yourself unless you manage others') |
| PATCH | `/api/v1/admin/crm/follow-ups/:id` | `crm.tasks.manage` | Reschedule, rename or reassign an open follow-up |
| POST | `/api/v1/admin/crm/follow-ups/:id/complete` | `crm.tasks.manage` | Mark a follow-up done, recording the outcome |
| POST | `/api/v1/admin/crm/follow-ups/:id/cancel` | `crm.tasks.manage` | Cancel an open follow-up |
| GET | `/api/v1/admin/crm/attachments` | ...SUBJECT_READ | Private files attached to an enquiry, lead or project |
| POST | `/api/v1/admin/crm/attachments` | ...SUBJECT_WRITE | Attach a private file (raw bytes; PDF, JPEG, PNG or WebP, verified from the content) |
| GET | `/api/v1/admin/crm/attachments/:id/file` | ...SUBJECT_READ | Download a private file (only for staff who may see its record) |

### 2.6 Operations

| Method | Path | Permission | What it does |
|---|---|---|---|
| GET | `/api/v1/admin/operations/dashboard` | `operations.read` | Upcoming projects, overdue tasks, open incidents and budget against spend |
| GET | `/api/v1/admin/operations/startable-leads` | `operations.manage` | Won leads with no project yet |
| GET | `/api/v1/admin/operations/tasks` | `operations.read` | Tasks across the projects the caller can see |
| GET | `/api/v1/admin/operations/incidents` | `operations.read` | Incidents across the projects the caller can see |
| GET | `/api/v1/admin/operations/projects` | `operations.read` | Event projects in the caller's scope |
| POST | `/api/v1/admin/operations/projects` | `operations.manage` | Start a project from a won lead (one per lead; you manage it by default) |
| GET | `/api/v1/admin/operations/projects/:id` | `operations.read` | A project with team, requirements, tasks, run sheet, budget, expenses and incidents |
| GET | `/api/v1/admin/operations/projects/:id/activity` | `operations.read` | Audit history of a project and everything in it |
| PATCH | `/api/v1/admin/operations/projects/:id` | `operations.manage` | Edit a project's details (send the version you edited) |
| POST | `/api/v1/admin/operations/projects/:id/status` | `operations.manage` | Move the project forward, or cancel it with a reason |
| POST | `/api/v1/admin/operations/projects/:id/members` | `operations.manage` | Add an active staff member to the project team |
| DELETE | `/api/v1/admin/operations/projects/:id/members/:staffId` | `operations.manage` | Remove someone from the team (their open tasks must be reassigned first) |
| POST | `/api/v1/admin/operations/projects/:id/tasks` | `operations.manage` | Add a task (the assignee must be on the team) |
| PATCH | `/api/v1/admin/operations/projects/:id/tasks/:taskId` | `operations.manage` | Edit or reassign a task |
| POST | `/api/v1/admin/operations/projects/:id/tasks/:taskId/status` | `operations.read` | Move a task (its assignee, or anyone who manages the project) |
| POST | `/api/v1/admin/operations/projects/:id/run-sheet` | `operations.manage` | Add a run sheet cue or a schedule milestone |
| PATCH | `/api/v1/admin/operations/projects/:id/run-sheet/:itemId` | `operations.manage` | Edit a run sheet item or mark it done |
| DELETE | `/api/v1/admin/operations/projects/:id/run-sheet/:itemId` | `operations.manage` | Remove a run sheet item |
| POST | `/api/v1/admin/operations/projects/:id/budget-lines` | `operations.manage` | Add a budget estimate line |
| PATCH | `/api/v1/admin/operations/projects/:id/budget-lines/:lineId` | `operations.manage` | Edit a budget estimate line |
| POST | `/api/v1/admin/operations/projects/:id/expenses` | `operations.manage` | Record an expense (a record only: no approval or payment) |
| POST | `/api/v1/admin/operations/projects/:id/expenses/:expenseId/void` | `operations.manage` | Void an expense record (kept, never deleted) |
| POST | `/api/v1/admin/operations/projects/:id/incidents` | `operations.incidents.report` | Report an incident on the project |
| PATCH | `/api/v1/admin/operations/projects/:id/incidents/:incidentId` | `operations.manage` | Triage, assign, resolve or close an incident (resolving needs a resolution) |

## 3. Rules worth knowing

| Rule | Detail |
|---|---|
| Optimistic concurrency | Enquiry triage, leads, customers, proposals, follow-ups, projects, tasks and incidents carry a `version`. A stale write gets 409 `CONFLICT` with detail `STALE_VERSION`. Enquiry status changes send `fromStatus` instead, because the legacy admin also writes that column. |
| Enquiry status after conversion | The lead drives it. NEW, CONTACTED and QUALIFIED map to QUALIFIED; PROPOSAL to PROPOSAL_SENT; NEGOTIATION to NEGOTIATION; WON to CONFIRMED; LOST to LOST. Each mirrored change also writes the website's `enquiry_activity` row, so the old trail stays complete. A manual change is refused with 409 detail `FOLLOWS_LEAD`, except ARCHIVED. |
| Duplicates | E-mails are compared lower-cased and phones in E.164 (a bare 10-digit Indian mobile gets +91). Creating or editing a profile that matches another active one returns 409 `CONFLICT` with detail `POSSIBLE_DUPLICATE` (the caller can see the match) or `POSSIBLE_DUPLICATE_HIDDEN` (the caller cannot), unless `allowDuplicate: true` is sent. `GET /admin/customers/duplicates` lists the visible matches and counts the hidden ones. A merge moves the duplicate's leads, interactions and notes and marks it MERGED. Nothing is deleted. |
| Money | Integers in paise (`*Minor`), INR only. Line tax is `subtotal × rate / 10000`, rounded half-up per line. `total = subtotal + tax` is also a database CHECK. |
| Sending a proposal | Needs at least one line item and a `validUntil` of today or later (India time). The lead must be open. |
| Projects | One per won lead (409 `ALREADY_EXISTS` on `leadId`). PLANNING → CONFIRMED → IN_PROGRESS → COMPLETED, with CANCELLED from any open status (a reason is required). Tasks, run-sheet entries and incidents can be given only to the manager or a team member. A member with open tasks cannot be removed. |
| Expenses | Never dated in the future and allowed on completed projects. They are never deleted; they are voided with a reason. |
| Files | PDF, JPEG, PNG or WebP, identified from the bytes, up to `MEDIA_MAX_BYTES`. Upload is a raw body (`POST /admin/crm/attachments?subjectType=&subjectId=&fileName=`). Downloads are always sent with `Content-Disposition: attachment` and `Cache-Control: private, no-store`. |
| Activity | `GET …/activity` returns the audit entries for the record, newest first, each with `actorName`. Enquiries also return the website's legacy `statusTrail`. |

## 4. Scopes

| Key | GLOBAL | ASSIGNED_LEAD | OWNED_RECORD |
|---|---|---|---|
| `enquiries.read`, `enquiries.manage` | All enquiries | Enquiries assigned to the caller | — |
| `leads.read`, `leads.update` | All leads | Leads assigned to the caller | Leads the caller created |
| `customers.read`, `customers.manage` | All profiles | Profiles with a lead assigned to the caller | Profiles the caller owns |
| `proposals.read`, `proposals.manage`, `proposals.send` | All proposals | Proposals on leads assigned to the caller | Proposals on leads the caller created |
| `crm.tasks.manage` | All follow-ups | — | Follow-ups assigned to the caller |
| `operations.read`, `operations.manage`, `operations.incidents.report` | All projects | — | Projects the caller manages or belongs to |

`enquiries.assign`, `leads.create` and `leads.assign` are GLOBAL only. Without an assign permission, a new enquiry or lead is assigned to the person who created it. Only Super Admin holds any of these keys until the founder approves the role matrix (`RBAC_DRAFT_ROLE_MATRIX.md`, Phase 6 proposal).

## 5. Tables

`enquiry_crm`, `crm_customers`, `crm_leads`, `crm_lead_stage_history`, `crm_requirements`, `crm_interactions`, `crm_notes`, `crm_follow_ups`, `crm_attachments`, `crm_proposals`, `crm_proposal_items`, `crm_proposal_revisions`, `event_projects`, `project_members`, `project_tasks`, `run_sheet_items`, `budget_lines`, `project_expenses` and `project_incidents`.

- **Migration:** `prisma/migrations/20261222090000_crm_operations/`. It is additive only and prepared for review. It has been applied only to local test databases.
- **`event_enquiries`:** gains no column. Its Prisma model gains one relation line only.
