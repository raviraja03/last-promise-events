# LAST PROMISE Mobile

Expo and React Native app for iOS and Android. Day 1 establishes the native app shell and architecture; customer and host workflows are planned separately.

## Development

From this directory:

```sh
npm install
npm run start
```

Then use `npm run ios` or `npm run android` with the corresponding simulator or device configured. Native builds require the local Xcode or Android toolchain, or an Expo development build.

Local API: create `apps/consumer/.env.local` (gitignored) with `EXPO_PUBLIC_API_BASE_URL=http://localhost:3300` and run the website (`npm run dev` at the repository root). On the Android emulator `localhost` is the emulator itself, so forward both ports first:

```sh
adb reverse tcp:8081 tcp:8081   # Metro
adb reverse tcp:3300 tcp:3300   # API
```

A physical device needs the computer's LAN address (or an HTTPS tunnel) instead of `localhost`.

Useful checks:

```sh
npm run typecheck
npm run lint
npm run doctor
```

Shared code (brand tokens, native components, session handling, API client) comes from `../../packages/@lp/*`. It is resolved through `tsconfig.json` paths and `metro.config.js`; see `../../packages/README.md`. `npm run typecheck` and `npm run lint` check those packages too.

Copy `.env.example` to `.env` only when configuring a public API origin. Expo embeds `EXPO_PUBLIC_*` values in the client bundle; never put secrets in them.

See [the mobile architecture](../../docs/MOBILE_ARCHITECTURE.md) and [launch plan](../../docs/LAUNCH_PLAN.md).
