# Feature boundaries

Routes in `src/app` stay thin: each route file re-exports a screen from `src/features/<feature>/screens`. Only layouts, `index` and `session-loading` hold navigation logic.

```text
features/<feature>/
  api.ts          query and mutation hooks (`auth` splits these into api/)
  screens/        one file per screen
  components/     UI used only by this feature
```

| Feature | Screens |
|---|---|
| `auth` | Welcome, Log in, Register, Forgot and Reset password, Verify email |
| `home` | Home |
| `catalog` | Explore, Vendor, Saved vendors |
| `events` | My events, Event, New and Edit event |
| `enquiries` | Enquire, Enquiry, Quotation |
| `bookings` | Booking, Review |
| `inbox` | Inbox, Chat |
| `notifications` | Notifications |
| `account` | Profile, Edit profile, Change password, Delete account |
| `dev` | Component library (development builds only) |

Dependency direction: `app → features → shared → @lp/*`. `shared` never imports from `features`; the session store lives in `shared/session` for that reason. Features may use another feature's `api` hooks, but not its screens. Code the Partner app or the server also needs belongs in `packages/@lp/*` (see `packages/README.md`).
