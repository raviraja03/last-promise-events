# Screen Inventory (consumer app)

Routes are under `apps/consumer/src/app/`. "Verified" means rendered on Android and inspected after the redesign (screenshot in `screenshots/after/`).

| Route | Screen | Primary action | Key components | Verified |
|---|---|---|---|---|
| `(auth)/welcome` | Welcome (guest entry) | Create an account | Band + hero image, Button onBand | ✅ 17 |
| `(auth)/login` | Log in | Log in | FormScreen, TextField, Button loading | ✅ 18, 19 |
| `(auth)/register` | Create account | Create account | TextField, Checkbox | Typecheck only |
| `(auth)/forgot-password`, `reset-password` | Password recovery | Send / Reset | FormScreen | Typecheck only |
| `verify-email` | Verify email | Verify | Code input, Button lg | Typecheck only |
| `(tabs)/home` | Home (signed in / guest) | Search, plan by occasion | Band, SearchBar, QuotationCard, BookingCard, VendorCard, StatusTimeline | ✅ 01, 14, 15, 20, 27 |
| `(tabs)/explore` | Explore vendors | Open vendor | SearchBar, Chips, BottomSheet filters, VendorCard, SkeletonList | ✅ 02, 22, 23 |
| `(tabs)/events` | My Events | Plan a new event | PageHeader, Tabs, EventCard, BookingCard, EmptyState | ✅ 04, 16 (guest) |
| `(tabs)/inbox` | Inbox | Open conversation | Avatar rows, unread pill | ✅ 09 |
| `(tabs)/profile` | Profile | Account rows | Avatar card, ListRow groups | ✅ 11 |
| `vendor/[slug]` | Vendor profile | Request a quotation | Hero image/monogram, Stars, AppImage rails, pinned footer, Toast | ✅ 03, 24 |
| `(account)/event/new`, `event/edit/[id]` | Event form | Create / Save | EventForm groups, DateField + MonthCalendar sheet | ✅ 13, 25 |
| `(account)/event/[id]` | Event detail | Find more vendors | Details card, enquiry cards, destructive ListRows | ✅ 05 |
| `(account)/enquire/[slug]` | Send enquiry | Send enquiry | Numbered steps, radio cards, chips, pinned footer | Typecheck only |
| `(account)/enquiry/[id]` | Enquiry | Next action (View booking) | StatusTimeline, QuotationCard, BottomSheet withdraw | ✅ 06, 21 |
| `(account)/quotation/[id]` | Quotation | Accept / Decline | Total card, item lines, totals, decline sheet | ✅ 07 |
| `(account)/booking/[id]` | Booking | Message vendor / Review | Notices, StatusTimeline history, cancel sheet | ✅ 08 |
| `(account)/chat/[id]` | Conversation | Send | Bubbles, system pills, round send button | ✅ 10 |
| `(account)/notifications` | Notifications | Open item | Rows with unread dot | ✅ 12 |
| `(account)/review/[bookingId]` | Write a review | Submit | Star picker with haptics | Typecheck only |
| `(account)/account/saved` | Saved vendors | Open vendor | VendorCard, EmptyState | Typecheck only |
| `(account)/account/edit`, `password`, `delete` | Account settings | Save / Delete | FormScreen, danger Button | Typecheck only |
| `dev/components` | Component library | — | Every component, light/dark toggle | ✅ 26 (dev builds only) |

No partner/vendor screens are in production navigation (see `UI_UX_IMPLEMENTATION_PLAN.md`, M4).
