/**
 * Payment routes - pay-after-service Stripe Checkout flow.
 * EVERY route requires a verified JWT (the webhook is registered
 * separately in app.js because it needs the raw body).
 *
 *   POST /api/payments/checkout            - start a full-amount Stripe
 *                                            Checkout session (owner only)
 *     body: { bookingId }
 *   POST /api/payments/verify              - server-side verification of
 *                                            the returned session (owner)
 *     body: { bookingId, sessionId, cancelled? }
 *   GET  /api/payments/booking/:bookingId  - payment attempts for a
 *                                            booking (viewer: owner /
 *                                            package manager / admin)
 *
 * Security notes:
 *   - amount, currency and transactionId are NEVER read from the
 *     body - the service derives them from the booking in the DB
 *   - "Paid" is only ever set by payment.service.fulfillCheckout after
 *     stripe.checkout.sessions.retrieve() confirms payment_status
 *   - there is no endpoint that marks a booking Paid directly
 */
const express = require("express");
const { validate } = require("../middleware/validate.middleware");
const { requireAuth } = require("../middleware/auth.middleware");
const {
  createCheckout,
  verifyPayment,
  listPayments,
} = require("../controllers/payment.controller");

const router = express.Router();

const bookingIdRule = { type: "string", required: true, maxLength: 64 };

// --- start checkout (the booking's own customer; rules in the service) ---
router.post("/checkout", requireAuth, validate({ bookingId: bookingIdRule }), createCheckout);

// --- verify after returning from Stripe (ids only, verdict server-side) ---
router.post(
  "/verify",
  requireAuth,
  validate({
    bookingId: bookingIdRule,
    sessionId: { type: "string", required: true, maxLength: 128 },
    cancelled: { type: "boolean" },
  }),
  verifyPayment
);

// --- payment attempts for one booking (visibility = booking visibility) ---
router.get("/booking/:bookingId", requireAuth, listPayments);

module.exports = router;
