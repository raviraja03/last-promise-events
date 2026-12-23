# Release 1: launch readiness checklist

**Audience:** the founder, deciding whether Release 1 may launch.
**Scope:** the Admin Panel and API track. Customer web and mobile are reported by their own developer.
**Prepared:** Phase 12 (D30), 2026-12-22.

## Classification: NOT READY

Release 1 cannot take a public launch decision yet. The reason is outside the code.

- **No real payment gateway** (D6).
- **No approved fee, GST and refund rules** (D11).
- **No legal approval** of the privacy policy, terms or refund policy (D15).
- **No real staging deployment**: no server access, and the staging DNS is not confirmed.

The software for the approved Release 1 workflows is built and proven in a production-like rehearsal (see `STAGING_DEPLOYMENT_REPORT.md` and `UAT_REPORT.md`). Once the items marked **Blocker** below are closed, a real staging deployment and UAT can move the classification up:
- to **READY WITH ACCEPTED RISKS** for a pilot;
- to **READY FOR LAUNCH APPROVAL**.

Each item below carries one of these statuses:
- **Done:** evidence exists.
- **Ready to do:** engineering is done; it needs an account, access or a decision.
- **Open:** work or a decision is outstanding.
- **Blocker:** launch cannot happen without it.

| # | Item | Status | Evidence / what is missing | Owner |
|---|---|---|---|---|
| 1 | Legal approvals | **Blocker** | D15 (legal) is open. No privacy, terms, refund or data-retention approval is recorded. RISK-E06. | Founder / legal |
| 2 | Privacy policy | **Blocker** | The CMS publishes policies (`GET /api/v1/public/policies/{slug}`, D23). **The text itself is not approved.** The customer website renders it (other developer). | Founder / legal; customer web |
| 3 | Terms and conditions | **Blocker** | As item 2. | Founder / legal |
| 4 | Refund policy | **Blocker** | D11 is open. **Refunds are not built** (D25). A paid booking cannot be cancelled: the API answers 409 `REFUND_REQUIRED`, and that path is tested. | Founder / CA; then engineering |
| 5 | Payment gateway approval | **Blocker** | D6 is open. Only the fake gateway exists, and production refuses it at start-up. Merchant onboarding (KYC, webhook URL) runs in calendar time. RISK-E01. | Founder |
| 6 | GST and fee rules | **Blocker** | D11 is open. Bookings record fee and GST as 0 and mark every total provisional. The finance report names refunds, fees and settlements as "not recorded". | Founder / CA |
| 7 | Email provider readiness | Ready to do | The SMTP adapter is tested end to end over STARTTLS in the rehearsal (invitations, booking, payment, ticket and support e-mails). **No provider account and no SPF, DKIM or DMARC yet** (D7, RISK-NS02). | Founder (account, DNS) |
| 8 | SMS provider readiness | Open (not needed for launch) | SMS is locked until DLT registration (D7, D27.6). E-mail carries every Release 1 message. RISK-NS03. | Founder |
| 9 | Domain and SSL | **Blocker** | Staging hostnames `staging-admin.` and `staging-api.` are **not confirmed**. Production `admin.` and `api.` are approved (D13) but **DNS and TLS are not verified**. The nginx and certbot steps are written (guide §2.9). | Founder / host |
| 10 | Staging deployed on a real server | **Blocker** | Not done: no server access. Only the local rehearsal exists. Steps: guide §2–§3, then the E2E (`apps/api/scripts/staging/e2e.mjs`). | Founder / host |
| 11 | Backup restoration | Open | Drill passed on local, production-shaped data (Phase 11: 60.6 MB, restored in 58 s). The scripts are written (`backup-db.sh`, `restore-drill.sh`). **No production backup exists. Off-server storage and a drill on the real database are outstanding.** RISK-T04. | Host / founder |
| 12 | Monitoring | Open | Readiness probes, the worker health listener and `healthcheck.sh` alerts are ready. **No external uptime monitor and no Sentry** (D13). RISK-T06. | Founder (choose service); engineering (wire up) |
| 13 | Support process | Open | The support desk is built and tested: tickets, replies, internal notes, escalation, resolution and customer e-mails. **Not defined yet:** who answers, hours, response targets, escalation contacts, `hello@` mailbox ownership. | Founder |
| 14 | Admin staff onboarding | Open | Invitation and password sign-in are proven in the rehearsal (staff MFA was removed afterwards by founder decision D31: RISK-R12-09). **Missing:** the staff list, the approved role matrix (D9; the draft is not applied), and a training session using `UAT_REPORT.md`. | Founder |
| 15 | Security sign-off | Open (conditional) | Engineering sign-off with conditions: `SECURITY_SIGNOFF.md`. **Independent review and founder sign-off are pending.** | Founder |
| 16 | Production database migration plan | **Blocker** | The production database also serves the customer website, and its migration status is **unknown** (D5). Ten additive Release 1 migrations would be applied. Needs, in order: a read-only status check, then agreement with the website owner, then a verified backup, then approval (guide §6). RISK-D04, RISK-G02. | Founder / website owner |
| 17 | Website time zone (RISK-T32) | Open | `SHOW timezone` on production and the website's fix (Phase 11 report §9). | Founder / website owner |
| 18 | `TRUST_PROXY` and nginx client-IP headers | Ready to do | Set to `loopback` in the staging template. nginx overwrites `X-Forwarded-For` in this track's server blocks. | Host |
| 19 | CI gate | Open | Workflow template ready (`deploy/ci/`). Activating it changes the whole repository, so it needs approval and agreement with the other developer. | Founder |
| 20 | Customer web and mobile integration | Open | Handover written (`API_INTEGRATION_HANDOVER.md`). Their integration and testing belong to the other developer. | Customer / mobile developer |
| 21 | UAT by admin staff | Open | Scenarios and the rehearsal's results are in `UAT_REPORT.md`. **Staff UAT on real staging has not happened.** | Founder / staff |
| 22 | Founder approval | **Pending** | Requested at the end of Phase 12. | Founder |

## Path to "READY WITH ACCEPTED RISKS"

1. Provision staging and deploy it (items 9 and 10), then run the E2E there and staff UAT (item 21).
2. Email provider with SPF, DKIM and DMARC (item 7). Uptime monitor and Sentry (item 12). A production backup with a drill (item 11).
3. Gateway test mode, then live keys (item 5), with the refund and GST rules (items 4 and 6) and their implementation.
4. Legal texts approved (items 1–3).
5. A production migration plan agreed with the website owner (item 16).
6. The founder accepts, in writing, the residual risks in `OUTSTANDING_RISK_REGISTER.md`. Examples: a single VPS, no point-in-time recovery, online-only check-in.
