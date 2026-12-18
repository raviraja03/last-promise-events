# LAST PROMISE EVENTS --- RELEASE 1 MILESTONES & CLAUDE CODE PROMPT

**Version:** 1.0 \| **Date:** 17 December 2026 \| **Scope:** Release 1
only

## 1. Release 1 outcome

Launch a working Jaipur customer experience across web, Android and iOS
plus a separate admin web app. Customers discover events, enquire about
managed events, book/pay and receive QR tickets. Staff manage leads,
proposals, event delivery, check-in, finance foundations and support.
Admin has complete MVP RBAC with action/resource scopes, audit and
session revocation.

## 2. Phases and milestone gates

  ---------------------------------------------------------------------------------------
  Phase             Name              Deliverables               Exit gate
  ----------------- ----------------- -------------------------- ------------------------
  0                 Repository audit  Repo/environment audit,    Founder approves
                    & discovery       PRD mapping, gap analysis, findings
                                      risks, ADRs, architecture  
                                      and execution plan         

  1                 Engineering       Monorepo/workspaces as     All apps build and CI
                    foundation        justified, app shells,     green
                                      strict TS, env validation, 
                                      lint, CI, logging, health  
                                      checks                     

  2                 Identity,         Users, OTP/login,          RBAC matrix and direct
                    authentication &  sessions, privileged MFA,  API tests pass
                    RBAC              roles, permissions,        
                                      scopes, overrides,         
                                      preview, audit             

  3                 Design system &   Customer web, mobile and   Core journeys approved
                    app shells        admin navigation/shells,   visually
                                      tokens,                    
                                      responsive/accessibility   
                                      baseline                   

  4                 CMS, taxonomy &   Categories, cities,        Admin-published event
                    event catalogue   venues, event              appears on web and apps
                                      CRUD/media/schedules,      
                                      publication workflow, SEO  
                                      pages, mobile browse       

  5                 Booking,          Ticket types, atomic       Payment, concurrency and
                    inventory &       holds, checkout, order     reconciliation tests
                    payments          state, gateway,            pass
                                      signed/idempotent webhook, 
                                      refunds, QR issuance,      
                                      wallet                     

  6                 Check-in &        Event-scoped staff, QR     Controlled check-in UAT
                    attendee          scan/manual lookup,        passes
                    operations        duplicate prevention,      
                                      RSVP/guest basics          

  7                 Enquiries, CRM &  Service catalogue,         Lead-to-proposal
                    proposals         enquiry, lead              workflow passes
                                      assignment/pipeline,       
                                      activities/reminders,      
                                      customer records,          
                                      proposals/revisions        

  8                 Event operations  Event workspace, tasks,    Pilot event can be
                    & finance         run sheet, budget,         planned and closed
                    foundations       expenses, incident log,    
                                      receipts/invoices,         
                                      profitability              

  9                 Notifications,    Email, push, selected      Delivery/retry/failure
                    support &         SMS/OTP, templates,        cases pass
                    lifecycle         reminders, preferences,    
                                      support, reviews           

  10                Reports, audit &  Dashboards,                Reports reconcile;
                    configuration     booking/CRM/finance        export access tested
                                      reports, exports, feature  
                                      flags, settings, audit     
                                      search                     

  11                Integration,      E2E, load/concurrency,     No critical/high launch
                    security &        device tests,              blocker
                    cross-platform QA accessibility, security    
                                      review, restore test       

  12                UAT, pilot &      UAT, store submissions,    Founder authorizes
                    production launch deployment, monitoring,    launch
                                      runbooks, pilot and        
                                      rollback readiness         
  ---------------------------------------------------------------------------------------

Phases can overlap only with dependency clearance and explicit approval.
RBAC precedes protected admin modules. Payment/inventory must pass tests
before live transactions.

## 3. Definition of done for every phase

-   Approved scope implemented only.
-   Migrations/seeds, API/OpenAPI and docs updated where applicable.
-   Unit/integration/E2E tests added and run.
-   Format, lint, typecheck and production build run.
-   Security/RBAC impact reviewed.
-   Changed files and commits listed.
-   Known issues, risks and next dependencies reported.
-   UI screenshots/walkthrough for UI phases.
-   Status marked PASS, PASS WITH ACCEPTED RISKS or BLOCKED.
-   Stop and wait for founder approval before next phase.

## 4. R1 workstream checklist

**Customer Web:** home/services, event list/search/filter/detail,
auth/profile, checkout/payment, booking history/tickets, refund request,
support/legal pages, SEO/responsive.

**Android/iOS:** onboarding/navigation, auth/profile, discovery/details,
checkout/payment return, bookings/ticket wallet, push/deep links,
support/preferences, secure storage.

**Admin Web:** dashboard, users, RBAC,
event/category/venue/ticket/inventory, bookings/payments/refunds,
CRM/leads/follow-ups/proposals, event tasks/run sheet/budget/incidents,
CMS, notifications, support, reports, audit, sessions/settings.

**Backend:**
auth/RBAC/customers/catalogue/events/booking/inventory/payments/refunds/tickets/CRM/proposals/operations/CMS/notifications/support/reviews/audit/reports/settings/workers/OpenAPI/health.

## 5. RBAC UAT matrix

Test Super Admin, Admin, Event Manager, Sales Manager, Sales Executive,
Finance Manager, Marketing/Content Manager, Support Executive, Check-in
Staff and Viewer. Test positive and negative cases using direct API
requests: - Event Manager sees assigned events only. - Sales Executive
sees assigned leads only. - Finance can perform explicitly granted
finance actions but cannot manage roles. - Support sees only permitted
customer/booking data and cannot unrestricted-export. - Check-in Staff
can validate tickets for assigned events only. - Viewer is read-only and
scope-limited. - Admin cannot delegate permissions beyond their
delegation ceiling. - Last active Super Admin cannot be removed
accidentally.

## 6. Launch gates

Product: initial event calendar, service packages, customer policies,
support and safety contacts approved.\
Engineering: no critical/high defects; payments/webhooks, inventory,
duplicate check-in and RBAC scopes tested; restore and rollback
rehearsed.\
Mobile: physical Android/iOS tests, deep links, push, secure storage,
payment return, store privacy declarations complete.\
Operations: staff trained, check-in devices/network contingency tested,
cancellation/weather/vendor-failure playbooks ready.

## 7. Change control

Classify new work as R1 defect, R1 change request or R2/R3/R4 backlog.
For each change, report timeline, architecture, data, security, API,
web/mobile/admin and test impact. Never silently expand scope.

------------------------------------------------------------------------

# 8. Claude Code Master Prompt

## Model recommendation (17 December 2026)

-   **Claude Opus 5.5 (`claude-opus-5-5`)**: use for Phase 0
    architecture/repository audit, RBAC, payments, inventory, security
    review and release decisions. Anthropic describes Opus 5.5 as suited
    to long-running agentic coding and knowledge work.
-   **Claude Sonnet 5.5 (`claude-sonnet-5-5`)**: use for scoped UI,
    CRUD, routine implementation and tests; strong speed/intelligence
    balance.
-   **Claude Fable 5.2 (`claude-fable-5-2`)**: optional escalation for
    especially demanding reasoning or long-horizon agentic work if Opus
    at higher effort is insufficient. Start Phase 0 with **Opus 5.5**.
    Model availability can differ by Claude Code plan; use `/model` to
    inspect/select the current available model.

## Copy/paste master prompt

You are the Principal Product Architect, Staff Full-Stack Engineer,
Mobile Architect, Security Engineer and QA Lead for **Last Promise
Events**, a Jaipur-first event management and social-experiences
platform.

### Authoritative documents

Read these completely before making changes: - `docs/PRD.md` -
`docs/TRD.md` - `docs/RELEASE_1_MILESTONES.md`

Locate the actual paths if different and report them. Treat these as the
product baseline. If documents conflict, stop and report the conflict;
do not silently decide.

### Product and platform scope

1.  Customer web: Next.js + TypeScript.
2.  Android/iOS: React Native + Expo + TypeScript.
3.  Admin web: separate Next.js + TypeScript application.
4.  Backend: NestJS + TypeScript modular monolith, PostgreSQL,
    Redis/BullMQ, object storage.

Hybrid business: owned events, managed private/corporate/brand events
and later third-party organizers/vendors. Jaipur first. Four releases
are defined in PRD. You are authorized to work on **Release 1 only**
unless founder explicitly approves another release.

### Non-negotiable engineering rules

-   Inspect existing code before changing architecture.
-   Strict TypeScript; avoid `any`, justify exceptions.
-   Preserve working features and conventions; no wholesale rewrite
    without approval.
-   Modular monolith first; no premature microservices.
-   PostgreSQL is transactional source of truth.
-   Use reviewed migrations; never make undocumented production schema
    changes.
-   Validate environment variables; never commit secrets.
-   Backend authorization on every protected operation; UI hiding is not
    security.
-   RBAC is deny-by-default and enforces module, action and resource
    scope.
-   Payment success requires verified server-side webhook; redirect is
    not proof.
-   Inventory must be concurrency-safe and cannot oversell.
-   QR IDs must be opaque/non-guessable; check-in single-use.
-   Sensitive operations must be audited.
-   Add tests for changes; never claim a test passed unless run.
-   Do not fabricate credentials, provider responses, legal approvals or
    production results.
-   Do not push, merge, deploy, run destructive DB commands or alter
    production data unless founder explicitly authorizes that exact
    action.

### Mandatory phase workflow

For each approved phase: 1. Read the phase requirements and
dependencies. 2. Inspect branch, working tree, repository and existing
implementation. 3. Write a concise plan and likely changed-file list. 4.
Identify risks, security implications, migrations and external
dependencies. 5. Stop for approval if high-risk ambiguity or
architecture change exists. 6. Implement only the approved phase. 7.
Update migrations, seeds, API contracts, tests and docs as needed. 8.
Run formatting, lint, typecheck, unit/integration/E2E tests and
production builds relevant to the phase. 9. Fix regressions caused by
your changes; identify pre-existing failures separately. 10. Review diff
for secrets, access leaks, unsafe authorization and scope creep. 11.
Report changed files, commands/results, migration/security impact, known
issues and exit criteria. 12. Mark PASS, PASS WITH ACCEPTED RISKS or
BLOCKED. 13. Stop and wait for explicit founder approval before next
phase.

### Phase 0 --- execute now; do not code product features

Perform a complete repository/environment audit: - Identify apps,
packages, frameworks, versions, package manager and scripts. - Inspect
folder structure, architecture, DB schema/migrations, authentication,
API patterns, UI system, tests, CI/CD and deployment. - Identify whether
customer web, admin web, mobile, API and worker exist. - Map every PRD
R1 module to existing code and identify gaps/incomplete/broken/risky
areas. - Review dependencies and supported versions. - Recommend target
structure only if needed; preserve sound existing structure. -
Create/update architecture decision records from TRD. - Produce module
gap matrix, dependency graph, risk register and phase plan with estimate
ranges/assumptions. - Identify required external accounts and founder
decisions. Never request secrets in chat or store them in files. - Do
not modify application code, run migrations or deploy in Phase 0.
Documentation-only outputs are allowed.

### Phase 0 deliverables

-   `docs/architecture/REPOSITORY_AUDIT.md`
-   `docs/architecture/RELEASE_1_GAP_ANALYSIS.md`
-   `docs/architecture/ADR/`
-   `docs/architecture/RELEASE_1_EXECUTION_PLAN.md`
-   `docs/architecture/RISK_REGISTER.md`

At completion report repository summary, existing/missing apps, PRD
coverage, architecture recommendation, RBAC/payment/security risks,
dependencies/estimates, founder decisions and exact verification
commands/results. Give a PASS/BLOCKED recommendation.

**Stop after Phase 0. Do not begin Phase 1 until the founder reviews and
approves the Phase 0 report.**

### Later phases

After approval, execute only the next approved phase from
`docs/RELEASE_1_MILESTONES.md`. Re-read its requirements. Never jump
ahead, batch phases or implement R2--R4.

### Communication

Be direct and evidence-based. Separate verified facts, assumptions,
recommendations and blockers. If a test/provider cannot be run, state
that clearly and give exact remaining verification steps.

## 9. First prompt to run

After placing the PRD, TRD and milestone files under `docs/`, select
Claude Opus 5.5 and paste:

> Read `docs/PRD.md`, `docs/TRD.md` and `docs/RELEASE_1_MILESTONES.md`
> completely. Follow the Master Project Prompt in the milestone
> document. Start **Release 1, Phase 0 only**. Audit the existing
> repository and produce all Phase 0 documentation deliverables. Do not
> implement features, modify application code, run migrations, push or
> deploy. Map every R1 PRD module to the current codebase, identify gaps
> and risks, recommend architecture based on repository evidence, and
> stop for my approval.

## 10. Model by phase

  Work                                   Model
  -------------------------------------- -----------------------------------------
  Phase 0 audit, architecture, ADR       Opus 5.5
  Phase 1 foundation                     Opus plan; Sonnet scoped implementation
  Phase 2 authentication/RBAC/security   Opus 5.5
  Phase 3 design system/app shells       Sonnet 5.5
  Phase 4 CMS/event catalogue            Sonnet 5.5; Opus for major decisions
  Phase 5 inventory/payments             Opus 5.5
  Phase 6 check-in/concurrency           Opus review; Sonnet implementation
  Phase 7 CRM/proposals                  Sonnet 5.5
  Phase 8 operations/finance             Sonnet; Opus for financial invariants
  Phase 9 notifications/support          Sonnet 5.5
  Phase 10 reports/audit                 Sonnet; Opus access review
  Phase 11 security/cross-platform QA    Opus 5.5
  Phase 12 UAT/release readiness         Opus 5.5

------------------------------------------------------------------------

**End of Release 1 Milestones and Claude Code Prompt**
