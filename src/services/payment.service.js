/**
 * Payment business logic - Stripe Checkout (sandbox / test mode).
 *
 * Payment model: PAY AFTER SERVICE COMPLETION, full amount only.
 *   1. customer submits a booking
 *   2. manager accepts (Confirms) it
 *   3. manager completes the catering event (eventStatus "Completed")
 *   4. customer pays the FULL booking amount via Stripe Checkout
 *   5. backend creates the Stripe Checkout Session (amount from DB)
 *   6. customer completes payment on Stripe's hosted page
 *   7. backend verifies the payment with Stripe's API
 *   8. booking.paymentStatus becomes "Paid" ONLY after that
 *      server-side verification
 *
 * Security rules enforced here (nothing about money is ever taken
 * from a request body or a frontend response):
 *   - amount  = booking.totalAmount, computed by booking.service when
 *               the booking was created (pricePerPerson * guestCount)
 *   - only the booking's own customer may start/verify a payment
 *   - the booking must be Confirmed and its event Completed
 *   - verification = stripe.checkout.sessions.retrieve() called on
 *     OUR server (plus the webhook, whose signature is verified with
 *     stripe.webhooks.constructEvent) - Stripe's supported mechanisms
 *   - fulfillCheckout() is the single, idempotent "money confirmed"
 *     path used by both the verify endpoint and the webhook; an atomic
 *     status guard makes duplicate successful payments impossible
 *
 * Attempt outcomes live on the Payment record (Paid/Failed/Cancelled);
 * a booking's paymentStatus only ever moves Pending -> Paid, so a
 * failed or cancelled attempt can simply be retried.
 */
const crypto = require("crypto");
const Stripe = require("stripe");
const Booking = require("../models/booking.model");
const Payment = require("../models/payment.model");
const { loadBooking, assertCanView } = require("./booking.service");
const { ApiError } = require("../utils/api-error");

const PAYMENT_STATUSES = Payment.STATUSES;

// ---------------------------------------------------------------------------
// Stripe client - the secret key lives ONLY in server .env, never in code
// or in any response (there is deliberately no publishable-key flow here:
// Checkout is Stripe-hosted, the browser only follows a URL).
// ---------------------------------------------------------------------------
let stripeInstance = null;

const getStripe = () => {
  if (stripeInstance) return stripeInstance;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    throw new ApiError(503, "Online payments are not configured on this server");
  }
  stripeInstance = new Stripe(key);
  return stripeInstance;
};

const getCurrency = () => (process.env.STRIPE_CURRENCY || "usd").toLowerCase();

// Stripe success/cancel redirects must go to ONE origin: use the first
// entry when CLIENT_URL lists several (comma-separated for CORS).
const getClientUrl = () =>
  (process.env.CLIENT_URL || "http://localhost:3000").split(",")[0].trim();

/** Unique transaction id, generated server-side (unique index backs it up). */
const generateTransactionId = () =>
  `TXN-${Date.now().toString(36).toUpperCase()}-${crypto
    .randomBytes(6)
    .toString("hex")
    .toUpperCase()}`;

/** Stripe Checkout works in minor units; amounts are whole dollars. */
const toCents = (amount) => Math.round(amount * 100);

/** API shape for one payment attempt (Stripe ids stay internal). */
const present = (payment) => ({
  _id: String(payment._id),
  bookingId: String(payment.bookingId),
  transactionId: payment.transactionId,
  status: payment.status,
  amount: payment.amount,
  currency: payment.currency,
  failureReason: payment.failureReason || "",
  paidAt: payment.paidAt || null,
  createdAt: payment.createdAt,
});

// ---------------------------------------------------------------------------
// Guards
// ---------------------------------------------------------------------------

/** Only the customer who created the booking may pay for it. */
const assertIsPayer = (user, booking) => {
  if (String(booking.customerId) !== user.id) {
    throw ApiError.forbidden("Only the customer who made this booking can pay for it");
  }
};

/**
 * Pay-after-service rules: Confirmed booking, event Completed, not
 * already paid. Everything here reads DB state, never the request.
 */
const assertBookingPayable = (booking) => {
  if (booking.paymentStatus === "Paid") {
    throw ApiError.conflict("This booking is already fully paid");
  }
  if (booking.bookingStatus !== "Confirmed") {
    throw ApiError.conflict("Payment opens only after the manager confirms the booking");
  }
  const phase = booking.eventStatus || "Confirmed";
  if (phase !== "Completed") {
    throw ApiError.conflict("Payment becomes available after the catering event is completed");
  }
  if (!(booking.totalAmount > 0)) {
    throw ApiError.conflict("This booking has no payable amount");
  }
};

// ---------------------------------------------------------------------------
// Idempotent fulfillment: the ONE function that may mark money as received.
// Called by POST /api/payments/verify and by the Stripe webhook.
// ---------------------------------------------------------------------------
const fulfillCheckout = async (sessionId) => {
  const stripe = getStripe();

  // Server-to-server retrieval - we never trust a browser (or even a
  // webhook payload) about whether payment happened; we ask Stripe.
  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (err) {
    if (err?.code === "resource_missing") {
      // A session Stripe no longer knows can never be paid - logging
      // and returning beats letting Stripe retry forever.
      console.warn(`[payments] Stripe session ${sessionId} not found - ignoring`);
      return { status: "unknown" };
    }
    throw err; // transient API failure: webhook path returns 5xx so Stripe retries
  }
  if (session.payment_status !== "paid") {
    return { status: "unpaid" };
  }

  const record = await Payment.findOne({ stripeSessionId: sessionId });
  if (!record) {
    // A session we never created - ignore it (log for investigation).
    console.warn(`[payments] Stripe session ${sessionId} has no payment record - ignoring`);
    return { status: "unknown" };
  }

  const booking = await Booking.findById(record.bookingId).lean();
  if (!booking) {
    console.warn(`[payments] payment ${record.transactionId} references a missing booking`);
    return { status: "unknown" };
  }

  // Full-amount guard: what Stripe actually charged must equal the
  // amount stored in OUR database for this booking.
  if (session.amount_total !== toCents(booking.totalAmount)) {
    console.error(
      `[payments] amount mismatch on ${sessionId}: stripe=${session.amount_total} db=${toCents(booking.totalAmount)}`
    );
    await Payment.updateOne(
      { _id: record._id, status: { $ne: "Paid" } },
      { $set: { status: "Failed", failureReason: "Verified amount did not match the booking" } }
    );
    return { status: "mismatch", transactionId: record.transactionId };
  }

  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id || null;

  // Atomic "first writer wins" guard: a concurrent or repeated
  // fulfillment of the same session finds status already "Paid" and
  // changes nothing - duplicate successful payments are impossible.
  const updated = await Payment.findOneAndUpdate(
    { _id: record._id, status: { $ne: "Paid" } },
    {
      $set: {
        status: "Paid",
        paidAt: new Date(),
        failureReason: "",
        stripePaymentIntentId: paymentIntentId,
      },
    },
    { new: true }
  );

  if (updated) {
    // Only the winning call flips the booking, and only to "Paid".
    await Booking.updateOne(
      { _id: booking._id, paymentStatus: { $ne: "Paid" } },
      { $set: { paymentStatus: "Paid" } }
    );
    return { status: "Paid", transactionId: record.transactionId, alreadyPaid: false };
  }

  return { status: "Paid", transactionId: record.transactionId, alreadyPaid: true };
};

/** Retire an un-payable pending attempt (expired / missing session). */
const retireAttempt = async (paymentId, reason) => {
  await Payment.updateOne(
    { _id: paymentId, status: "Pending" },
    { $set: { status: "Cancelled", failureReason: reason } }
  );
};

// ---------------------------------------------------------------------------
// POST /api/payments/checkout - start a full-amount Checkout session
// ---------------------------------------------------------------------------
const createCheckout = async (user, bookingId) => {
  const booking = await loadBooking(bookingId);
  assertIsPayer(user, booking);
  assertBookingPayable(booking);

  const stripe = getStripe();
  const amount = booking.totalAmount;

  // Reuse an attempt whose Stripe session is still open instead of
  // creating a second payable session for the same booking.
  const open = await Payment.findOne({
    bookingId: booking._id,
    status: "Pending",
    stripeSessionId: { $type: "string" },
  }).sort({ createdAt: -1 });

  if (open) {
    let session = null;
    try {
      session = await stripe.checkout.sessions.retrieve(open.stripeSessionId);
    } catch {
      session = null; // session gone -> retire the attempt below
    }

    if (session && session.status === "open" && session.payment_status === "unpaid") {
      return {
        url: session.url,
        sessionId: session.id,
        transactionId: open.transactionId,
      };
    }
    if (session && session.payment_status === "paid") {
      // It completed while we weren't looking - verify it properly.
      await fulfillCheckout(session.id);
      throw ApiError.conflict("This booking is already fully paid");
    }
    // Expired / un-payable session: cancel the attempt, start a new one.
    await retireAttempt(open._id, "Checkout session expired");
  }

  // Drop any record left behind by a failed session creation so the
  // unique indexes stay clean and the flow can retry.
  await Payment.deleteMany({
    bookingId: booking._id,
    status: "Pending",
    stripeSessionId: { $exists: false },
  });

  // Our record first (it owns the transactionId embedded in metadata).
  const record = await Payment.create({
    bookingId: booking._id,
    customerId: booking.customerId,
    managerId: booking.managerId || null,
    transactionId: generateTransactionId(),
    amount, // from the database - the request body never carries money
    currency: getCurrency(),
    status: "Pending",
  });

  let session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: "payment", // one-time FULL payment - no partial/advance flow
      // Charge only in STRIPE_CURRENCY: Adaptive Pricing would convert
      // the price into the buyer's local currency, and the resulting
      // amount_total would no longer equal booking.totalAmount (the
      // verification guard would then reject a payment Stripe actually
      // took). One DB amount -> one charge currency, always.
      adaptive_pricing: { enabled: false },
      client_reference_id: String(booking._id),
      ...(user.email ? { customer_email: user.email } : {}),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: getCurrency(),
            unit_amount: toCents(amount),
            product_data: {
              name: `Caterly booking ${String(booking._id)}`,
              description: `Full payment for the catering event on ${new Date(
                booking.eventDate
              ).toUTCString().slice(0, 16)} UTC`,
            },
          },
        },
      ],
      metadata: {
        bookingId: String(booking._id),
        transactionId: record.transactionId,
      },
      success_url: `${getClientUrl()}/dashboard/customer/bookings/${booking._id}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${getClientUrl()}/dashboard/customer/bookings/${booking._id}?payment=cancelled&session_id={CHECKOUT_SESSION_ID}`,
    });
  } catch (err) {
    console.error("[payments] checkout session creation failed:", err.message);
    await Payment.updateOne(
      { _id: record._id, status: "Pending" },
      { $set: { status: "Failed", failureReason: "Could not start the Stripe checkout session" } }
    );
    throw new ApiError(502, "Could not start the payment session. Please try again.");
  }

  await Payment.updateOne({ _id: record._id }, { $set: { stripeSessionId: session.id } });

  return { url: session.url, sessionId: session.id, transactionId: record.transactionId };
};

// ---------------------------------------------------------------------------
// POST /api/payments/verify - called when the customer returns from Stripe.
// The client only supplies the session id; EVERYTHING else (paid? how
// much? which booking?) is answered by Stripe's API on our server.
// ---------------------------------------------------------------------------
const verifyPayment = async (user, bookingId, { sessionId, cancelled = false }) => {
  const booking = await loadBooking(bookingId);
  assertIsPayer(user, booking);

  const id = String(sessionId || "").trim();
  if (!/^cs_[A-Za-z0-9_]+$/.test(id)) {
    throw ApiError.badRequest("Validation failed", ['"sessionId" is not a valid Checkout Session id']);
  }

  // The session must belong to THIS booking - a stolen session id
  // from someone else's payment can never verify here.
  const record = await Payment.findOne({ stripeSessionId: id });
  if (!record || String(record.bookingId) !== String(booking._id)) {
    throw ApiError.notFound("Payment session not found for this booking");
  }

  // Idempotent: an already-verified payment reports Paid immediately.
  if (record.status === "Paid" || booking.paymentStatus === "Paid") {
    return { paymentStatus: "Paid", transactionId: record.transactionId, amount: record.amount };
  }

  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(id);

  if (session.payment_status === "paid") {
    const result = await fulfillCheckout(id);
    if (result.status === "mismatch") {
      throw ApiError.conflict(
        "The payment could not be matched to this booking's amount. Please contact support."
      );
    }
    return { paymentStatus: "Paid", transactionId: record.transactionId, amount: record.amount };
  }

  // Not paid. A cancelled return or an expired session retires the
  // attempt (Stripe is asked first, so the client cannot lie about it).
  if (session.status === "expired") {
    await retireAttempt(record._id, "Checkout session expired");
  } else if (cancelled) {
    await retireAttempt(record._id, "Customer cancelled checkout");
  }

  const fresh = await Payment.findById(record._id).lean();
  return {
    paymentStatus: fresh.status, // "Pending" | "Cancelled" | "Failed"
    transactionId: fresh.transactionId,
    amount: fresh.amount,
  };
};

// ---------------------------------------------------------------------------
// GET /api/payments/booking/:bookingId - payment attempts for a booking
// (visible to whoever may see the booking: customer / manager / admin)
// ---------------------------------------------------------------------------
const listPayments = async (user, bookingId) => {
  const booking = await loadBooking(bookingId);
  assertCanView(user, booking);

  const rows = await Payment.find({ bookingId: booking._id })
    .sort({ createdAt: -1 })
    .limit(20)
    .lean();

  return rows.map(present);
};

// ---------------------------------------------------------------------------
// Stripe webhook - signature-verified with the official library, raw body.
// This is what guarantees fulfillment even if the customer never comes
// back to our site (Stripe's own requirement for Checkout fulfillment).
// ---------------------------------------------------------------------------
const handleWebhook = async (rawBody, signatureHeader) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new ApiError(503, "Webhook verification is not configured on this server");
  }

  const stripe = getStripe();

  let event;
  try {
    // Verifies the Stripe-Signature header (HMAC over the raw payload)
    // with the endpoint's signing secret - rejects forgeries/replays.
    event = stripe.webhooks.constructEvent(rawBody, signatureHeader || "", secret);
  } catch (err) {
    throw ApiError.badRequest("Webhook signature verification failed");
  }

  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      // Re-retrieves the session from Stripe before trusting anything.
      await fulfillCheckout(event.data.object.id);
      break;
    }
    case "checkout.session.async_payment_failed": {
      await Payment.updateOne(
        { stripeSessionId: event.data.object.id, status: "Pending" },
        { $set: { status: "Failed", failureReason: "Payment failed" } }
      );
      break;
    }
    case "checkout.session.expired": {
      await Payment.updateOne(
        { stripeSessionId: event.data.object.id, status: "Pending" },
        { $set: { status: "Cancelled", failureReason: "Checkout session expired" } }
      );
      break;
    }
    default:
      break; // other event types are intentionally ignored
  }

  return { received: true, type: event.type };
};

module.exports = {
  PAYMENT_STATUSES,
  createCheckout,
  verifyPayment,
  listPayments,
  handleWebhook,
  fulfillCheckout, // exported for tests / reuse
};
