# Mobile feature boundaries

Routes in `src/app` stay thin and compose feature screens. Feature code lives in `src/features/<feature>`; cross-feature infrastructure belongs in `src/shared` only when reused within this app, and in `packages/@lp/*` (see `packages/README.md`) when the Partner app or the server needs it too. Day 1 creates route placeholders only for future product areas.

- `auth`: the Welcome screen and this app's session store instance (built with `@lp/mobile-core`); no authentication workflow exists yet.
- `discovery`, `enquiries`, `events`, `invitations`, `guests`, `rsvp`, `profile`: reserved for future feature-owned UI, contracts, and behavior. These folders intentionally contain no business modules yet.
- `home`: current branded welcome screen foundation.
