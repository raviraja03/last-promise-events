# LAST PROMISE Mobile

Expo and React Native app for iOS and Android. Day 1 establishes the native app shell and architecture; customer and host workflows are planned separately.

## Development

From this directory:

```sh
npm install
npm run start
```

Then use `npm run ios` or `npm run android` with the corresponding simulator or device configured. Native builds require the local Xcode or Android toolchain, or an Expo development build.

Useful checks:

```sh
npm run typecheck
npm run lint
npm run doctor
```

Copy `.env.example` to `.env` only when configuring a public API origin. Expo embeds `EXPO_PUBLIC_*` values in the client bundle; never put secrets in them.

See [the mobile architecture](../../docs/MOBILE_ARCHITECTURE.md) and [launch plan](../../docs/LAUNCH_PLAN.md).
