/**
 * Payment - one record per payment ATTEMPT for a booking.
 *
 * Payment model: PAY AFTER SERVICE COMPLETION, full amount only.
 * The customer pays the whole booking amount in one Stripe Checkout
 * session after the manager has completed the event. Advance or
 * partial payments are structurally impossible: there is no endpoint
 * that accepts an arbitrary amount - the amount is always copied from
 * booking.totalAmount (server-computed when the booking was created).
 *
 * Statuses (attempt level):
 *   Pending   - checkout session created, money not received yet
 *   Paid      - Stripe confirmed payment AND the backend verified it
 *               server-side (the ONLY path to booking.paymentStatus = "Paid")
 *   Failed    - Stripe reported the attempt as failed (e.g. async
 *               payment failure) or verification found an inconsistency
 *   Cancelled - customer backed out, or the checkout session expired
 *
 * A booking's own paymentStatus only ever becomes "Paid" - failed or
 * cancelled ATTEMPTS never make the booking un-payable again, so the
 * customer can simply retry with a fresh session.
 *
 * Uniqueness:
 *   - transactionId: our own generated id (TXN-...), one per attempt
 *   - stripeSessionId: partial unique index - a Stripe session can
 *     only ever be attached to a single record
 */
import mongoose from "mongoose";

const PAYMENT_STATUSES = ["Pending", "Paid", "Failed", "Cancelled"];

const paymentSchema = new mongoose.Schema(
  {
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      index: true,
    },
    // Denormalized from the booking so payment records stay readable
    // even if the booking's visibility rules change later.
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    managerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Server-generated unique transaction id - shown to the customer
    // and the admin/manager dashboards. Never comes from the client.
    transactionId: { type: String, required: true, unique: true },

    // Stripe identifiers - written ONLY by the backend (from Stripe's
    // API responses), never accepted from a request body.
    // The field is absent until the session exists, which is why the
    // unique index below uses a partialFilterExpression.
    stripeSessionId: { type: String },
    stripePaymentIntentId: { type: String, default: null },

    // Snapshot of the booking's DB amount at attempt time, in minor
    // units handled at the Stripe layer (dollars here, x100 for cents).
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "usd" },

    status: { type: String, enum: PAYMENT_STATUSES, default: "Pending", index: true },
    failureReason: { type: String, default: "" },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// One Stripe Checkout Session belongs to exactly one payment record.
// Partial index: records without a session yet are not indexed, so
// multiple "session-less" records never collide.
paymentSchema.index(
  { stripeSessionId: 1 },
  { unique: true, partialFilterExpression: { stripeSessionId: { $type: "string" } } }
);

// "the attempts of this booking" / "open attempts of this booking"
paymentSchema.index({ bookingId: 1, status: 1 });

const Payment = mongoose.model("Payment", paymentSchema);

export { PAYMENT_STATUSES as STATUSES };
export default Payment;
