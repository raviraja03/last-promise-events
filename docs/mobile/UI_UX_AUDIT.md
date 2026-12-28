# Mobile UI/UX Audit (baseline)

Audited on the Android emulator (Pixel 10 Pro XL, Expo Go, SDK 58) against the local API, signed in as a local test consumer. Baseline screenshots of the 13 core screens are in `screenshots/before/`. All of them were rendered and inspected.

## Summary

The baseline app was functionally complete for the consumer journey, but it looked like a developer theme rather than a premium wedding and events brand. Every screen used the same dark surface, the same outlined box and the same gold, so nothing had hierarchy and the photography-led brand of the website was absent.

## Findings

| # | Area | Finding | Severity |
|---|---|---|---|
| 1 | Colour | Monotone dark espresso everywhere; gold used for buttons, chips, borders, links and headings at once, so the accent meant nothing | High |
| 2 | Brand | No imagery anywhere (website has rich photography); system font only; did not resemble the website's ivory sections + charcoal bands | High |
| 3 | Hierarchy | Every card an identical outlined box; eyebrow + title repeated on every section; 10pt eyebrows too small | High |
| 4 | Icons | Emoji used as icons (🔔 📅 ♡ ✓ ›), which render differently per platform and cannot be themed | Medium |
| 5 | Layout | Buttons capped at 360px, misaligned on large phones; inconsistent gutters | Medium |
| 6 | Feedback | No skeletons (spinner only), no toasts or success confirmation after create/send/accept, no offline state | High |
| 7 | Destructive flows | Cancel/decline/withdraw expanded inline inside cards; easy to trigger, hard to read | Medium |
| 8 | Navigation | Profile was a text-only menu; no grouping; vendor page had a generic header over the content | Medium |
| 9 | Forms | Long single-column event form with no grouping; date typed as text; required vs optional unclear | Medium |
| 10 | Tokens | Hard-coded colours in screens (e.g. #F2A7A7 for errors); no dark/light theming | Medium |
| 11 | Accessibility | Proposed accent colours fail AA as text on ivory (champagne 2.5:1, terracotta 3.2:1, sage 3.7:1); several icon buttons unlabeled; chips 40pt | High |
| 12 | Money | Totals not visually prioritised on quotation and booking; no tabular figures | Low |

## What was already good (kept)
- A clear consumer journey: explore → vendor → enquiry → quotation → booking → review, with chat.
- Typed routes, protected stacks, TanStack Query caching and the session restore flow.
- The final LAST PROMISE logo asset (unchanged; now always shown on a dark band).

## Outcome
Every finding above is addressed in the implementation. See `UI_UX_QA_REPORT.md` for the after-state evidence and `screenshots/after/` for comparison.
