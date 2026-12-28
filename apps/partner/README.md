# Last Promise Partner (vendor app)

Expo and React Native app for vendors, on the same SDK, dependency versions and shared `@lp/*` packages as the [Consumer app](../consumer/README.md).

**Status:** app shell only (fonts, theme, providers, welcome screen). Sign-in and the business screens are not built yet; see [the requirements](../../docs/mobile/VENDOR_REQUIREMENTS.md).

```sh
npm install
npm run ios        # or: npm run android
npm run typecheck
npm run lint
npm run doctor
```

- `src/app`: routes only. Each route file re-exports a screen.
- `src/features/<feature>`: `screens/`, `components/` and `api.ts` for that feature.
- `src/shared`: helpers used by more than one feature. Create it when first needed.
- Code needed by both apps goes in `../../packages`.
