# ADR-001 — Monorepo and package manager

**Status:** **Accepted** (founder, 2026-12-18, D4 — npm workspaces + Turborepo) · **Date:** 2026-12-18

> **Founder confirmation (2026-12-18, P1-C1):** ADR-001 is authoritative over the Phase 1 prompt's package names. The existing `@lp/contracts`, `@lp/brand`, `@lp/utils`, `@lp/api-client`, `@lp/mobile-core` and `@lp/ui-native` are kept and **not renamed**. `packages/config` and `packages/db` are added. React Native Metro compatibility must be preserved.

## Context

Repository evidence (`origin/launching-soon` @ `38a298f`):

- **Website + backend.** The Next.js app sits at the **repository root**: `package.json`, `src/`, `prisma/`, `next.config.ts`. It is built and deployed with `npm` from the root. Production (Ubuntu VPS + nginx) runs it from a root checkout.
- **Mobile.** `apps/mobile` is an Expo SDK 58 app with its **own** `package.json` and `package-lock.json`, installed separately.
- **Shared packages.** `packages/{brand,contracts,api-client,mobile-core,ui-native,utils}` are plain TS source packages with **no npm workspaces**. They are consumed through `tsconfig` path aliases and a custom Metro resolver (`apps/mobile/metro.config.js`). This was a deliberate earlier decision ("Option B", `docs/mobile/ARCHITECTURE.md` §2.1): it protected the production deploy and avoided duplicate React copies.
- **Rules and versions.** `apps/mobile/AGENTS.md` mandates "npm only". The web uses TypeScript `^5` and the mobile app `~6.0.3`, so two TypeScript majors are in use.
- **No tooling.** There is no CI, no task runner and no shared TS or ESLint config package.

TRD §4 proposes `apps/{customer-web,admin-web,mobile,api,worker}` + `packages/{api-client,contracts,config,design-tokens,validation,utilities}`, with "pnpm workspaces + Turborepo … if compatible with the existing repo".

R1 adds three deployables (admin-web, api, worker). Path aliases without workspaces will not scale to five apps that share contracts, a DB client and config, so the "Option B" trade-off no longer holds.

## Decision (accepted, founder D4, 2026-12-18)

1. **Adopt npm workspaces + Turborepo. Do not use pnpm.** This keeps the existing "npm only" rule in `apps/mobile/AGENTS.md` and the npm-based production build. A Phase 1 workspace spike still has to prove three things under npm workspaces before the layout change is merged:
   - `expo-doctor` passes.
   - The iOS and Android `expo export` bundles contain a single copy of React and React Native.
   - The Next.js builds pass.

   If the spike fails, keep the current path-alias set-up for `apps/mobile` only, and bring it into the workspace later. Do not switch package manager.
2. **Incremental migration (D4: "preserve existing code and migrate incrementally").** Each step is its own reviewed PR, and the existing apps must stay buildable and operational after every step:
   1. Add the root workspace + `turbo.json` with **no moves** (the existing root app is still the root package).
   2. Move the mobile app and the shared packages into the workspace.
   3. Move the website to `apps/customer-web`, with the deploy-path change made at the same time (ADR-010).
   4. Add `apps/api` and `apps/worker` (ADR-004).
   5. Add `apps/admin-web` (ADR-002).
3. **Target layout.** Keep the existing package names where they already exist:

   ```text
   apps/customer-web   ← moved from repository root (src/, public/, next.config.ts)
   apps/admin-web      ← new; receives src/app/admin + admin components
   apps/mobile         ← unchanged path
   apps/api            ← new NestJS (ADR-004)
   apps/worker         ← new BullMQ worker (same codebase/modules as api, separate entrypoint)
   packages/contracts  ← existing @lp/contracts (zod; also covers TRD "validation")
   packages/api-client ← existing @lp/api-client
   packages/brand      ← existing @lp/brand (= TRD "design-tokens"; keep the name)
   packages/utils      ← existing @lp/utils (= TRD "utilities")
   packages/db         ← new: Prisma schema, migrations, generated client (api + worker only)
   packages/config     ← new: tsconfig/eslint presets, env schema helpers
   packages/mobile-core, packages/ui-native ← existing, mobile-only
   infrastructure/{nginx,systemd,scripts,monitoring}
   ```
   The marketplace code moves with its app unchanged. It is isolated by feature flags, not removed (ADR-011).
4. **One TypeScript major** across the workspace. The mobile app is on `~6.0.3` and the web on `^5`. Align them in Phase 1 after checking that Next.js and NestJS support the chosen major. Any version change needs its own approved PR: the Phase 0 restriction "do not upgrade packages" stays in force until Phase 1 is approved.
5. **One root `package-lock.json`.** It replaces the per-app lockfiles in the same PR that brings that app into the workspace.
6. **Move the website from the root to `apps/customer-web` in one dedicated, reviewed PR.** That PR must also update the production deploy procedure (ADR-010), because the VPS currently builds from the root. It must not be deployed while the 502 incident is open.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| pnpm workspaces + Turborepo (TRD suggestion) | Rejected by the founder (D4). It would break the npm-only rule and needs Metro/hoisting work for Expo. |
| Keep "Option B" (aliases, no workspaces) | It does not scale to api + worker + admin-web sharing `packages/db`. There is no task graph, and CI caching is hard. |
| Nx | Heavier than R1 needs. The TRD names Turborepo. |
| Leave the website at the root and add the others under `apps/` | A mixed root package complicates the workspace globs and CI. The move costs about one PR. |

## Consequences

- **Production deploy.** The deploy script and working directory change. This must be coordinated with ADR-010 and the open 502 incident (`docs/launch/INCIDENT_2026-12-16_502.md`).
- **Metro.** The custom Metro resolver becomes unnecessary under workspaces. Remove it only after the spike shows that Expo's default monorepo support resolves correctly.
- **CI.** CI (Phase 1) runs `turbo run lint typecheck test build` with remote caching optional.

## Open questions / founder input

- D4 is decided. The move of the website into `apps/customer-web` remains subject to the Phase 1 approval gate and the 502 fix (`../INCIDENT_502_DIAGNOSIS.md`).
