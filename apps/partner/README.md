# Last Promise Partner (vendor app)

Expo and React Native app for vendors, on the same SDK, dependency versions and shared `@lp/*` packages as the [Consumer app](../consumer/README.md).

**Status:** first working version. See [the requirements](../../docs/mobile/VENDOR_REQUIREMENTS.md) for the full scope.

| Feature | Built |
|---|---|
| `auth` | Welcome, log in, register, verify email, reset password |
| `business` | Registration, profile, verification status, switcher, role permissions (`useCan`) |
| `dashboard` | Counts, setup checklist, tab badges |
| `leads`, `quotations` | List, detail, decline; draft, edit, send, withdraw, new version |
| `bookings` | List, detail, confirm, decline, complete, cancel |
| `inbox`, `notifications` | Conversations, chat, notification list |
| `services` | List, add, edit, remove |

Not built yet: verification documents and image uploads, portfolio, calendar, reviews, team, change password, delete account, push.

Create `.env.local` with `EXPO_PUBLIC_API_BASE_URL=http://localhost:3300`. On the Android emulator also run `adb reverse tcp:3300 tcp:3300`.

```sh
npm install
npm run ios        # or: npm run android
npm run typecheck
npm run lint
npm run doctor
```

- `src/app`: routes only. Each route file re-exports a screen.
- `src/features/<feature>`: `screens/`, `components/` and `api.ts` for that feature.
- `src/shared`: helpers used by more than one feature. Data hooks key everything under `['business', businessId, …]`, so one call refreshes a business.
- Code needed by both apps goes in `../../packages`.
