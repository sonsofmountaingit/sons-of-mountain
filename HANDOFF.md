# HANDOFF — Зимен Ботев dates / early-bird / orders (2026-12-08, late)

## Task state
User thread: side cart + included/not-included drawer card (committed & pushed, `e202b10`),
then prod-data work for destination **Зимен Ботев (id 23, slug `zimen-botev`)** on the sons server.

## Done (verified)
1. **Code (main, `e202b10`, pushed):** add-to-cart opens CartSheet (`cartOpen` moved into
   `src/lib/cart-store.ts`, `AddToCartButton` calls `setCartOpen(true)`); BookingDrawer renders
   Payload `included`/`notIncluded` card (`BookingDrawer.tsx` + `DestinationBookingController.tsx`
   + trips/programs/destinations `[slug]/page.tsx`). `npx tsc --noEmit` clean.
2. **Prod DB (sons server, `sons-of-mountains-postgres-1`, user postgres, db sonsofmountains):**
   - Inserted December departure row: `destinations_departure_dates` (_order 0, start
     `2026-12-26 12:00+00`, end `2026-12-27 12:00+00`, spots_remaining 10, early_bird fields NULL).
   - Fixed corrupted main dates: `UPDATE destinations SET start_date='2026-12-26 12:00', end_date='2026-12-27 12:00' WHERE id=23`
     (was start `2027-02-27` / end `2026-12-27` — end before start; caused chip "27.02 – 27.12").
   - Verified live SSR HTML of `https://sonsofmountain.com/destinations/zimen-botev` (NOTE: domain is
     `sonsofmountain.com`, `.com` singular; `sonsofmountains.com` 404s): chips render
     `26.12 – 27.12` and `27.02 – 28.02`.

## Current DB facts (destination 23)
- `destinations`: spots_available=10, spots_total=12, max_participants=12, early_bird_spots=2,
  early_bird_price=110 (regular 130), early_bird_until=**2026-12-12** (still active, 4 days out).
- Departure rows: Dec 26 (eb NULL, spots 10), Feb 27 (eb_spots_remaining=**1**, until 2027-02-13, spots 10).

## Open question — orders vs December date
User stated: "WE HAVE 2 orders for this for the **december** date." Query (`orders` ⋈ `orders_items`
on `i._parent_id = o.id`, `i.destination_id=23`) returned BOTH orders with `start_date=2027-02-27`:
- order 165, paid/full, Стефан Хубанов, sbhubanov@gmail.com, qty 1, early_bird 1 @110, **start 2027-02-27**
- order 28, paid/full, Yuli Angelova, yuliyanangelov@gmail.com, qty 1, early_bird 1 @110, **start 2027-02-27**

→ The 2 paid orders point at the FEB date, not December. Next session must clarify with user and likely:
migrate both order items' `start_date` to `2026-12-26`, then fix spots math
(Feb row spots_remaining 10→12, Dec row 10→8, or per `early-bird.ts`/`spotsForDate` logic),
and check `orders_participant_links` / installments for follow-on rows referencing the date.

## Why the Dec chip pre-existed the insert
Screenshot 18:34 showed a `26.12 – 27.12` chip before my insert; a Dec row existed then and was
deleted between 18:34 and my first query (~19:00+). Backup `/root/backup-departure-dates-17-23-2026-12-08.sql`
(17:23) has no Dec rows — check caddy/docker logs or session history if provenance matters.

## Unverified
- No browser screenshot of the fixed chips taken (SSR HTML verified only).
- Early-bird display logic for the Dec row with NULL eb fields not exercised (dest-level deadline
  12.12.2026 still active — Dec chip may show regular €130 instead of €110).
- Nothing committed on top of `e202b10`; worktree had no code changes from the DB work.
