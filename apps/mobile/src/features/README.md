# Mobile feature boundaries

Routes in `src/app` stay thin and compose feature screens. Feature code lives in `src/features/<feature>`; cross-feature infrastructure belongs in `src/shared` only when reused. Day 1 creates route placeholders only for future product areas.

- `auth`: session persistence and navigation state only; no authentication workflow exists yet.
- `discovery`, `enquiries`, `events`, `invitations`, `guests`, `rsvp`, `profile`: reserved for future feature-owned UI, contracts, and behavior. These folders intentionally contain no business modules yet.
- `home`: current branded welcome screen foundation.
