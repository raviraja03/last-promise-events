# Shared packages (`@lp/*`)

These are plain TypeScript source packages shared by the mobile apps and, later, the website server.

- **No build step, no npm workspaces, no `node_modules` of their own.** Each consuming app compiles them and supplies their peer dependencies. See `docs/mobile/ARCHITECTURE.md` §2.1.
- **The website does not use them yet.** It excludes `packages/` from its `tsconfig.json` and ESLint. It will alias `@lp/contracts` and `@lp/utils` when `/api/v1` is built (M2).

| Package | Platform | Contents | Peer dependencies |
|---|---|---|---|
| `@lp/brand` | any | Design tokens: colours, typography, spacing, radii, borders, shadows, layout widths, motion, accessibility rules. The canonical logo file is `assets/last-promise-logo.png`, byte-identical to `public/images/last-promise-logo.png`. | — |
| `@lp/utils` | any | Pure helpers: URL checks and joining, money and date formatting. | — |
| `@lp/contracts` | any | zod schemas shared by the API and its clients. Today: the API error formats (v1 envelope and current website format). | zod 4 |
| `@lp/api-client` | any (uses `fetch`) | `createApiClient()`: base URL, Bearer token, `ApiError` / `NetworkError` with `code`, `fields` and `requestId`. | via `@lp/contracts` |
| `@lp/mobile-core` | React Native | SecureStore session storage, Zustand session store factory, `AppProviders` (safe area + TanStack Query), `createAppApi()` (the `/api/v1` client bound to the session), connectivity flag. | react, expo-secure-store, zustand, @tanstack/react-query, react-native-safe-area-context |
| `@lp/ui-native` | React Native | `Screen` (safe area, keyboard, scroll), `AppText`, `Button`, `Logo`, `EmptyState`, `ErrorState`, `LoadingState`. | react, react-native, react-native-safe-area-context |

## Dependency direction

Nothing may import in the reverse direction, and apps are never imported by packages.

```text
brand, utils            (leaf: no @lp imports)
contracts      → utils? (currently none)
api-client     → contracts, utils
mobile-core    → api-client
ui-native      → brand
```

## Rules

- **Imports.** Import other packages by their `@lp/*` name, never by relative `../` paths. Bare imports (`react`, `zod`, …) resolve to the consuming app's own `node_modules`.
- **Platform.** `brand`, `utils`, `contracts` and `api-client` must stay platform-neutral: no React Native, Node or DOM-only APIs beyond `fetch`.
- **No placeholders.** Add code here only when an app or the server uses it.
- **Checks.** Run them with `npm run typecheck` and `npm run lint` in `apps/consumer`; both include these packages.
