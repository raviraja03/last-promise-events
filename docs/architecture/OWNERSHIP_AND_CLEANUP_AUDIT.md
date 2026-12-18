# Ownership and Cleanup Audit (Phase 1)

**Date:** 2026-12-18 · **Branch:** `release-1/phase-1-foundation` · **Base:** `launching-soon` @ `38a298f` (never pushed to; see D19)
**Trigger:** founder instruction "Phase 1 — Repository cleanup and architecture foundation" (2026-12-18), recorded as D18–D19 in `DECISION_LOG.md` §4.
**Scope of this track from now on:** **Admin Panel and Backend API only.** The customer web application and the mobile application belong to the other developer's track and are not modified by this track.

## 1. Tracks and how authorship was established

| Track | Who (Git author) | Owns |
|---|---|---|
| **Customer/Mobile track** ("other developer") | Peeyush Jain | The website at the repository root, `apps/mobile`, `packages/mobile-core`, `packages/ui-native`, and the shared packages they created |
| **Admin/API track** ("our track") | raviraja03, commits dated 2026-12-18 (`03e0c1f` onward), plus all uncommitted work in this working copy | Architecture docs; Phase 1 foundation; from now on `apps/admin-web`, `apps/api`, `apps/worker` and their packages (§5) |

**Evidence used:** `git log --all` with author and date; `git show --stat` for each commit; `git diff 38a298f HEAD`; `git status --porcelain --ignored`; the uncommitted diff of every file, compared against `HEAD`. Every uncommitted change refers to our Milestone 1.2 and founder decision D2 in its code comments and docs. The other developer's last commit is `38a298f` (2026-12-16). They had **no uncommitted work** in this working copy.

### 1.1 Commit history by author

| Commit | Date | Author | Summary | Track |
|---|---|---|---|---|
| `b6cbf97` | 11-17 | raviraja03 (GitHub noreply) | README added (branch `development`) | Pre-track (repository setup) |
| `b810be5`, `eb422d5` | 11-23/24 | Peeyush Jain | Website + enquiries | Customer/Mobile |
| `104dce8` | 12-03 | Peeyush Jain | Mobile app foundation | Customer/Mobile |
| `ba2cb57` | 12-03 | raviraja03 (GitHub noreply) | "port read from .env file" (`scripts/run-next.mjs`, `package.json`) | **Pre-track**, see §3.3 |
| `e42612d`, `9ee131e`, `38a298f` | 12-14/16 | Peeyush Jain | Homepage, error pages, marketplace, mobile screens, shared packages | Customer/Mobile |
| `03e0c1f`, `38700e2`, `0709cc2` | 12-18 | raviraja03 | Phase 0 docs, D17 renames, D6–D17 decisions | Admin/API (docs only) |
| `af069a9` | 12-18 | raviraja03 | Stop tracking generated files | Admin/API (Milestone 1.1) |
| `d349a1b` | 12-18 | raviraja03 | npm workspaces + Turborepo | Admin/API (Milestone 1.1) |
| `fe817d8` | 12-18 | raviraja03 | Milestone 1.1 progress docs | Admin/API (docs only) |

### 1.2 Branches at audit time

| Branch | Local | Remote | Note |
|---|---|---|---|
| `release-1/phase-1-foundation` (current) | `fe817d8` | `fe817d8` | This phase's branch |
| `launching-soon` | `38a298f` | `38a298f` | R1 base. **Never pushed to** (D19); untouched |
| `main` | `eb422d5` | `eb422d5` | Untouched |
| `development` | `b6cbf97` | `b6cbf97` | Untouched |

No stashes. No staged or untracked work belonging to anyone but our track.

## 2. Findings: our changes inside the customer web and mobile applications

### 2.1 Uncommitted: Milestone 1.2 "customer web migration" (**not authorised; restored**)

`DECISION_LOG.md` (committed) authorised **Milestone 1.1 only**. The working copy nevertheless contained a complete, uncommitted Milestone 1.2. `MONOREPO_MIGRATION_MAP.md` §4 (uncommitted) described it as "approved", but no approval is recorded in the decision log. Under D18 it modifies the customer web application, so it is out of this track's scope.

| Change | Files | Classification |
|---|---|---|
| Move of the whole website from the root to `apps/customer-web/` (`git mv`, staged) | 171 renames: `src/`, `public/`, `prisma/` (schema + 2 migrations), `tests/`, `scripts/`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs`, `prisma7.config.ts`, `.env.example`, `AGENTS.md` | Ours · customer web · **restored** |
| Marketplace flag code (D2) **in the website's source** | new `src/lib/feature-flags.ts`, `src/proxy.ts`, `tests/feature-flags.test.ts`; edited `src/server/http.ts`, `src/components/admin/AdminNavigation.tsx`, `src/app/admin/{page,enquiries/page,enquiries/[id]/page,vendors/page,reviews/page}.tsx`, `.env.example` | Ours · customer web · **restored** |
| Path and config changes for the move | `next.config.ts` (`turbopack.root`, `outputFileTracingRoot`), `tsconfig.json` (`@lp/*` paths, `exclude`) | Ours · customer web · **restored** |
| Website manifest split | new `apps/customer-web/package.json`; root `package.json` turned into a workspace-only manifest (website dependencies and scripts removed); `package-lock.json` | Ours · customer web manifest · **restored** |
| Workspace and config files | `turbo.json`, `.gitignore`, `packages/{api-client,brand,contracts,utils}/package.json` (TypeScript devDependency), `packages/README.md` | Ours · shared files · **restored** (they only supported the move) |
| Docs describing the move | `docs/WORKSPACES.md`, `docs/architecture/MONOREPO_MIGRATION_MAP.md` §4, `docs/architecture/RELEASE_1_EXECUTION_PLAN.md` (status row) | Ours · docs · **restored**; the outcome is recorded in this audit instead |

**Production impact if it had shipped:** the deploy path would have changed (`.env` location, uploads directory, build directory) while production is down with a 502. It was never committed, pushed or deployed.

### 2.2 Committed: Milestone 1.1 (`af069a9`, `d349a1b`), **authorised; retained, founder to confirm (P1-C8)**

`git diff 38a298f HEAD` outside `docs/`:

| Change | Touches the other developer's app? | Effect on functionality |
|---|---|---|
| Root `package.json`: added `packageManager`, `workspaces` (4 shared packages), scripts `typecheck` and `verify`, devDependency `turbo@2.11.17` | **Yes, the root manifest is also the website's manifest.** Additions only; the existing `dev`, `build`, `start`, `lint`, `test` and `db:*` scripts are unchanged. | None. Build and start commands are unchanged. |
| `package-lock.json` | Shared | Adds `turbo` and the workspace links. No existing version changed. |
| Untracked `src/generated/prisma/*` (12 files), `next-env.d.ts`, `tsconfig.tsbuildinfo` (`af069a9`) | **Yes, website paths.** These files were already listed in the other developer's `.gitignore` but were still tracked. They stay on disk and are regenerated by `npm run build` (`prisma generate`). | None for `build`/`start`. Fixes `tsc` on a fresh checkout (RISK-T10). |
| `turbo.json`, `.editorconfig`, `.gitignore` (`.turbo/`) | Shared root files, new or additive | None |
| `packages/{brand,utils,contracts,api-client}`: `typecheck` script, `tsconfig.json`, `packages/tsconfig.base.json`; `api-client` declares its `@lp/*` dependencies | Shared packages (authored by the other developer) | None. Metadata only; no source change. |
| `apps/mobile/**`, `packages/mobile-core`, `packages/ui-native` | **No changes** | — |
| Website source (`src/`, `public/`, `prisma/`, `tests/`, `scripts/`, configs) | **No changes** (generated files excepted, see above) | — |

These changes were made under an explicit founder authorisation (Milestone 1.1), add to the files without changing existing behaviour, and were verified. They are **retained** rather than reverted, because a revert would need new revert commits on files the other developer also relies on. The founder confirms or overrides this in P1-C8. If the founder overrides it, the exact revert is `git revert --no-commit d349a1b af069a9`, run and reviewed in its own approved step.

### 2.3 Not attributable to this track: preserved, nothing done

- Every commit by Peeyush Jain (`b810be5`, `eb422d5`, `104dce8`, `e42612d`, `9ee131e`, `38a298f`).
- `apps/mobile/**`: identical to `38a298f`. Our earlier verification run left an **ignored** `apps/mobile/node_modules/` (an install artefact; not source, not tracked). It is left in place: removing it would delete a folder, and it does not affect the app.

### 2.4 Uncertain ownership: none blocking, one noted

- **`ba2cb57` "port read from .env file"** (2026-12-03, account raviraja03 via GitHub web, before this track existed). It changed `scripts/run-next.mjs` and `package.json`. The other developer's later commits build on it. Production port handling may depend on it. **Not reverted.** It predates the Admin/API track, and the founder should confirm whether it counts as part of the customer-web baseline (P1-C9). Recommendation: treat it as baseline.

## 3. Cleanup performed

### 3.1 Backup (outside the repository)

`D:\king-files\lp-backups\phase1-cleanup-20261218\`

| File | Contents | SHA-256 |
|---|---|---|
| `HEAD.txt` | `fe817d8…` | `7006bdc4…2be7` |
| `git-status-before.txt` | Full `git status --porcelain` (187 entries) | `d2df6238…48d1` |
| `staged.patch` | `git diff --cached --binary -M` | `5ea85333…87b6` |
| `unstaged.patch` | `git diff --binary` | `6ec94bff…637a` |
| `worktree-snapshot.tar` | 341 entries: `apps/customer-web/` (without `.next/`), including the 4 untracked files, plus every modified root, package and doc file | `25ca25c8…57e6` |

Full hashes are in `SHA256SUMS` in the backup folder. The marketplace-flag implementation (D2) inside the snapshot can be handed to the customer-web owner as a reference (P1-C4).

### 3.2 Restoration steps (targeted; no reset, no clean, no folder deletion)

1. Checked that none of the original root paths existed, then ran `git mv apps/customer-web/<item> <item>` for each of the 12 moved items. This also moved the ignored generated Prisma client inside `src/`.
2. Moved the ignored build artefacts we had produced (`.next/`, `next-env.d.ts`, `tsconfig.tsbuildinfo`) back to the root with `mv`.
3. Deleted only the 4 files this track had created (all in the backup): `apps/customer-web/package.json`, `src/lib/feature-flags.ts`, `src/proxy.ts`, `tests/feature-flags.test.ts`. Then removed the now-empty `apps/customer-web/` directory with `rmdir`, which refuses to remove a non-empty directory.
4. `git restore --source=HEAD --staged --worktree -- <18 named paths>`: only the files this track had modified.
5. Removed the dangling workspace link `node_modules/customer-web`, which our install had created.

### 3.3 Verification after cleanup

| Check | Result |
|---|---|
| `git status --short` | Clean |
| `git diff HEAD` | Empty |
| `git diff 38a298f HEAD -- apps/mobile packages/mobile-core packages/ui-native` | Empty: mobile identical to the other developer's baseline |
| `git diff 38a298f HEAD -- <website source and config, excluding src/generated>` | Empty: website source identical to the other developer's baseline |
| `npm ls --depth=0` | No missing, invalid or extraneous packages |
| `npm run verify` (`turbo run lint typecheck test build`) | **8/8 tasks successful.** The production build lists every route, marketplace included. |
| Secret scan (`git grep` for assigned `SECRET/PASSWORD/API_KEY/TOKEN` values) | No matches. No `.env` file exists in the working copy. |

## 4. Consequences for the approved architecture

These approved items require changes to the customer web or mobile app, so this track can no longer deliver them. Each one is recorded for a founder decision in `DECISION_LOG.md` §4.2:

| Approved item | Requires changing | Conflict |
|---|---|---|
| ADR-001 §2 step 3 / D4: move the website to `apps/customer-web` | Customer web | P1-C3 |
| D2 / ADR-011 §2: `FEATURE_MARKETPLACE` and `EXPO_PUBLIC_FEATURE_MARKETPLACE` | Customer web, mobile | P1-C4 |
| ADR-005 / Milestone 1.7: move Prisma to `packages/db` | Website `prisma/` | P1-C5 |
| ADR-002 §3, ADR-004 §3: retire legacy `/admin`, `/api/admin`, legacy `/api/v1` behind flags; RISK-S04 XFF fix in `src/lib/enquiries/security.ts` | Customer web | P1-C6 |
| ADR-001 §2 step 2: bring mobile into the workspace (Expo spike) | Mobile | P1-C3 |

## 5. Ownership boundaries for Admin/API development

**Rule:** this track creates and changes files only in the paths it owns. Shared paths change only additively, with a note to the other track in the PR. The other track's paths are read-only to this track.

### 5.1 Owned by the Admin/API track (create and change freely, through reviewed PRs)

| Path | Purpose | Basis |
|---|---|---|
| `apps/admin-web/**` | New admin panel (Next.js, own origin, noindex) | ADR-002, D13 |
| `apps/api/**` | New NestJS modular monolith (single authoritative R1 backend) | ADR-004, D3 |
| `apps/worker/**` | BullMQ worker (same modules, separate entrypoint) | ADR-004, ADR-010 |
| `packages/config/**` | env-schema helpers, tsconfig/eslint presets for this track's apps | ADR-001 |
| `packages/db/**` | **Blocked until P1-C5 is decided** | ADR-005 |
| `infrastructure/{nginx,systemd,scripts,monitoring}/**` for `admin-web`, `api` and `worker` | Templates only; nothing deployed | ADR-010 |
| `docs/architecture/**`, `docs/PRD.md`, `docs/TRD.md`, `docs/RELEASE_1_MILESTONES.md` | Architecture and planning | Phase 0 |

### 5.2 Shared: additive changes only, announced to the other track

| Path | What this track may change | What it must not change |
|---|---|---|
| Root `package.json` (also the website's manifest) | Add entries for this track's workspaces to `workspaces`; add root scripts that only target this track's workspaces | The website's `dependencies`, `devDependencies`, `dev`/`build`/`start`/`lint`/`test`/`db:*` scripts, `allowScripts` |
| `package-lock.json` | Changes produced by `npm install` for this track's workspaces | Any version change of a dependency the website or mobile uses. **Review the lockfile diff in every PR.** |
| `turbo.json`, `.gitignore`, `.editorconfig` | New entries for this track's workspaces | Existing entries for the website |
| `packages/contracts`, `packages/utils`, `packages/api-client`, `packages/brand` | Additive exports (new schemas, new helpers) | Breaking changes or renames (P1-C1) without the other developer's review |
| `.github/workflows/**` (Milestone 1.9) | Jobs for this track's workspaces; shared security jobs (gitleaks, audit) | Gating the website's or mobile's checks without agreement |
| Database schema and migrations | **Nothing until P1-C5 and gate G3** | Any migration; any change to existing tables |

### 5.3 Owned by the Customer/Mobile track (read-only to this track)

- The website at the root: `src/**` (including the legacy `src/app/admin/**`, `src/app/api/**`, `src/server/**`, `src/lib/**`), `public/**`, `prisma/**`, `tests/**`, `scripts/**`, `next.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs`, `prisma7.config.ts`, `.env.example`, `AGENTS.md`
- `apps/mobile/**`, `packages/mobile-core/**`, `packages/ui-native/**`, `packages/eslint.config.mjs`
- `docs/launch/**`, `docs/mobile/**`, `docs/LAUNCH_PLAN.md`, `docs/MOBILE_ARCHITECTURE.md`, `docs/PHASE_04_SETUP.md` (historical banners per C7 need that track's agreement)

**The legacy admin and legacy API stay in the Customer/Mobile track's code.** This track builds their replacements in `apps/admin-web` and `apps/api` and does not edit the legacy code. Retiring a legacy route (gate G-Legacy) is done by, or with the approval of, the customer-web owner.

## 6. Open items for the founder

See `DECISION_LOG.md` §4.2 (P1-C3 … P1-C9) and `RISK_REGISTER.md` (RISK-G01 … RISK-G05). The most urgent is **P1-C5 (database ownership)**: it blocks `packages/db` (Milestone 1.7) and every Phase 2 API feature that needs a table.
