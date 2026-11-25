# Live Authentication and Checkout Fix Summary

## Problem

Live authentication and checkout requests were failing or producing inconsistent order state:

- Login and password reset returned `503` because server routes called the public site back through Caddy.
- A valid 100% discount checkout created a €0 Live Stripe Session, but the webhook rejected Stripe's valid `payment_status: paid` response for a zero-total Session.
- A 99% live payment succeeded and emails were delivered, but the order temporarily remained `pending` while fulfillment was already completed.
- Payload admin pages failed when application fields existed without matching PostgreSQL columns.
- Installment orders needed reliable first-payment confirmation, future balance charging, retries, and status visibility.

## Implemented

- Switched auth routes to Payload Local API; no internal localhost/public URL loop.
- Added server-side auth and checkout validation.
- Kept Redis rate limiting and added owned, safely releasable idempotency locks.
- Added Live Stripe €0 Checkout support for legitimate 100% discounts and vouchers.
- Accepted both Stripe zero-total outcomes: `paid` and `no_payment_required`, while requiring `amount_total = 0`.
- Added promotion and voucher reservation/consumption/release handling.
- Added order payment and fulfillment state fields, including `partially_paid` installment state.
- Added installment PaymentIntent idempotency, saved-payment-method preservation, retries, and failure recovery.
- Added Stripe webhook event tracking, duplicate protection, and reconciliation for pending or incomplete orders.
- Added retry-safe inventory, voucher, discount, loyalty, invoice, and confirmation-email handling.
- Added cleanup for failed/expired orders and carpool reservations.
- Added missing Payload/PostgreSQL schema migrations for orders, installments, webhook events, promotion reservations, abandoned carts, favorites, and payment-state protection.
- Added a database trigger preventing stale writes from downgrading confirmed orders from paid/partially paid states.
- Added customer/admin visibility for payment and installment states.
- Hardened Forgejo CI/CD to build exact commit images, migrate before app startup, verify schema, and restart payment recovery.

## Verification

- TypeScript, production build, diff, and workflow YAML checks pass locally.
- Production database backup was created and verified:
  `/opt/sons-of-mountains/backups/sonsofmountains-pre-deploy-20260902T155955Z.dump`
- Existing production data was preserved.
- Redis and payment recovery are healthy.
- A real 99% Live Stripe order for €1.20 completed successfully, including Stripe receipt and confirmation email.

## Remaining verification

- Run the controlled Live Mode 100% discount/voucher checkout after the final payment-state fix is deployed.
- Verify the resulting Stripe Session, webhook event, order status, promotion consumption, inventory decrement, and fulfillment state.
- Confirm production migration history contains the final migration and monitor autonomous recovery without manual intervention.
