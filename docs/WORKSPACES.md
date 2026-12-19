# Workspaces and task runner

**Since:** Phase 1, Milestone 1.1 (2026-12-18) · **Decisions:** ADR-001 (founder D4: npm workspaces + Turborepo; P1-C1: keep the `@lp/*` package names)
**Migration plan:** `docs/architecture/MONOREPO_MIGRATION_MAP.md`

## Current layout (transitional)

The website is the **root package** and stays there for the Admin/API track (D18): it belongs to the Customer/Mobile track, and any move to `apps/customer-web` is that track's decision (P1-C3, `docs/architecture/DECISION_LOG.md` §4.2). New Admin/API apps go under `apps/` as additional workspaces.

| Path | Package | In npm workspaces? | Checked by |
|---|---|---|---|
| `/` (website) | `lastpromiseevents` | root | root `lint`, `typecheck`, `test`, `build` |
| `apps/admin-web` | `admin-web`: staff admin shell (Next.js 16, own origin; ADR-002) | ✅ | `lint`, `typecheck`, `test`, `build` |
| `apps/api` | `api`: NestJS 12 API, `/api/v1` (ADR-004; see `docs/architecture/API_DEVELOPMENT_GUIDE.md`) | ✅ | `lint`, `typecheck`, `test`, `build` |
| `packages/brand` | `@lp/brand` | ✅ | `typecheck` |
| `packages/utils` | `@lp/utils` | ✅ | `typecheck` |
| `packages/contracts` | `@lp/contracts` | ✅ | `typecheck` |
| `packages/api-client` | `@lp/api-client` | ✅ | `typecheck` |
| `packages/mobile-core` | `@lp/mobile-core` | ❌ not yet | `apps/mobile` typecheck and lint |
| `packages/ui-native` | `@lp/ui-native` | ❌ not yet | `apps/mobile` typecheck and lint |
| `apps/mobile` | `last-promise-mobile` | ❌ not yet (own `package-lock.json`) | `apps/mobile` scripts |

**Why mobile is not in the workspace yet.** npm workspaces install peer dependencies automatically, so adding `mobile-core` or `ui-native` would pull React Native and Expo into the root `node_modules`. The mobile app, `mobile-core` and `ui-native` join together in a separate, gated step after an Expo/Metro spike (RISK-T08). Until then, `apps/mobile/metro.config.js` resolves every bare import from `apps/mobile/node_modules` only.

## Commands

| Command (from the repository root) | What it does |
|---|---|
| `npm ci` | Installs root and workspace dependencies from the single root `package-lock.json` |
| `npm run verify` | `turbo run lint typecheck test build` across the root app and the workspace packages |
| `npm run typecheck` | Root app: `prisma generate && next typegen && tsc --noEmit`. Works on a fresh checkout. |
| `npm run build` / `npm start` | **Unchanged.** The production build and start of the website. |
| `npx turbo run typecheck --filter=@lp/contracts` | One package |
| `cd apps/mobile && npm ci && npm run typecheck && npm run lint` | Mobile app plus all `@lp/*` packages, with Expo rules |

## Conventions

- **Package manager:** npm only (`packageManager: npm@11.21.3`). Never commit other lockfiles.
- **Versions:** new tool dependencies are pinned exactly (e.g. `turbo@2.11.17`). Version upgrades of existing dependencies are separate, approved changes.
- **Package names:** `@lp/<name>`; no renames (P1-C1). New packages: `packages/config` (Milestone 1.6) and `packages/db` (Milestone 1.7).
- **Exports:** packages ship TypeScript source (`main`/`types` → `src/index.ts`); there is no build step yet. Cross-package imports use the `@lp/*` name and are declared in `dependencies`.
- **Dependency direction:** apps → packages, never the reverse (see `packages/README.md`).
- **Platform rule:** `brand`, `utils`, `contracts` and `api-client` must not import React Native, Node-only or DOM-only APIs (beyond `fetch`).
- **Turborepo tasks** (`turbo.json`):
  - `typecheck` depends on the dependencies' `typecheck`.
  - Root-app tasks are `//#lint`, `//#typecheck`, `//#test`, `//#build`. They are **not cached**, because their inputs include environment files and the Prisma schema.
  - `//#build` runs **after** `//#typecheck`. Both run `prisma generate` and write to `.next/`, so they must not run in parallel.
- **Generated files are not tracked:** `src/generated/prisma`, `next-env.d.ts` and `*.tsbuildinfo` are produced by `prisma generate`, `next typegen` / `next build` and `tsc`.
- **Formatting:** `.editorconfig` sets the baseline (UTF-8, LF, 2 spaces). A code formatter (e.g. Prettier) is **not adopted yet**. Enforcing one requires a repository-wide reformat commit, which needs its own approval.

## Deployment note

Commit `chore: stop tracking generated files` removes the stale generated Prisma client from Git. Any server that later checks out this branch **must run `npm run build` (which runs `prisma generate`) before `npm start`**, as the existing build script already does. No production deploy is authorised by this milestone.
