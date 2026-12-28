# UX Flows (consumer)

Each flow lists the steps, the screen's single primary action and the feedback the user receives. API contracts are unchanged; these flows use the existing `/api/v1` endpoints.

## 1. First open (guest)
Splash (charcoal, held until fonts load) → **Welcome** (hero band: "The experience begins here.") → *Create an account* | *Log in* | *Continue browsing* → Home as guest.
- The guest Home shows Plan by occasion, categories, featured vendors and "How it works" (a four-step timeline), with "Create a free account" at the end.
- Guest tabs (My Events, Inbox) show a sign-in prompt card instead of an empty or broken screen.

## 2. Discover → vendor
Home search bar (acts as a button) → **Explore** → category chips / Filters sheet (city) → result count + "Clear filters" → **Vendor**.
- The vendor page leads with a hero image, or a monogram band when the vendor has no cover image. Then: Verified line, name, rating stars, description, contact, services with prices, portfolio and reviews.
- Pinned footer: starting price plus **Request a quotation** (guest: *Log in to enquire*).
- The heart saves the vendor and confirms with a toast: "Saved to your list".

## 3. Plan an event
Home "Plan by occasion" tile (pre-selects type) or My Events → *Plan a new event* → **Event form**, in three groups (The occasion / When and where / Details for vendors). The date is picked from a calendar sheet or left empty if flexible. → Toast "Event created" → Event detail.

## 4. Enquire
Vendor → Request a quotation → **Enquire**: 1 · Which event? (radio cards) · 2 · Services (chips) · 3 · Your message → pinned *Send enquiry*.
- A privacy note explains that contact details are shared only with this vendor.
- Unverified email shows a warning notice with a link to verify.
- On success: toast "Enquiry sent to …" → the enquiry screen.

## 5. Quotation → booking
Notification / Home "Your next steps" → **Quotation**: total first, then items, totals and terms.
- Pinned *Decline* / *Accept*. Accept asks for confirmation, then shows a toast and links to the booking.
- Decline opens a bottom sheet with an optional reason.
- **Booking**: the status notice ("Your date is confirmed"), details, history timeline, and pinned *Message vendor* (after the event: *Write a review*).
- Cancel lives in a bottom sheet and requires a reason.

## 6. Conversation
Inbox → **Chat**: your messages in the ink fill, vendor messages on surface, and system events (quotation sent, booking confirmed) as centred pills. "Details" in the header opens the enquiry.

## 7. Review
Completed booking → *Write a review* → star picker (haptic per star, word labels) → optional title and text → toast.

## 8. Account
Profile → grouped rows:
- Planning: Notifications, Saved vendors.
- Account and privacy: Edit profile, Change password, Sign out, Delete account.
- Delete is a danger action with explicit consequences ("Anonymises your account; records are kept").

## Cross-cutting states
- **Loading:** skeleton lists, never a blank screen.
- **Error:** ErrorState "Couldn't load this" with a Try again button.
- **Empty:** EmptyState with an icon, a sentence and one action.
- **Offline:** a banner when a request fails for network reasons; it clears on the next success.
- **Pull to refresh:** on all lists.
- **Android back:** follows the stack. Sheets close on back and on scrim tap.
