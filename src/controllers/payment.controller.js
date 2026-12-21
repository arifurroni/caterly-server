/**
 * Payment controller - thin HTTP layer over payment.service.
 *
 * Authorization lives in the service (only the booking's own customer
 * may start or verify a payment; anyone allowed to VIEW the booking
 * may read its payment attempts). No money-related value is ever read
 * from the request body - only ids.
 */
const { sendSuccess } = require("../utils/api-response");
const paymentService = require("../services/payment.service");

/**
 * POST /api/payments/checkout - create a Stripe Checkout Session for
 * the FULL booking amount (amount comes from the database).
 * Body: { bookingId }
 */
const createCheckout = async (req, res, next) => {
  try {
    const session = await paymentService.createCheckout(req.user, req.body?.bookingId);
    return sendSuccess(res, session, "Checkout session created");
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/payments/verify - verify the payment with Stripe's API
 * after the customer returns from Checkout. The frontend only sends
 * ids; the Paid/Failed verdict comes from the server.
 * Body: { bookingId, sessionId, cancelled? }
 */
const verifyPayment = async (req, res, next) => {
  try {
    const result = await paymentService.verifyPayment(req.user, req.body?.bookingId, {
      sessionId: req.body?.sessionId,
      cancelled: req.body?.cancelled === true,
    });
    const message =
      result.paymentStatus === "Paid"
        ? "Payment verified - this booking is fully paid"
        : result.paymentStatus === "Cancelled"
          ? "Payment attempt cancelled"
          : "Payment not completed yet";
    return sendSuccess(res, result, message);
  } catch (error) {
    return next(error);
  }
};

/** GET /api/payments/booking/:bookingId - attempts for one booking. */
const listPayments = async (req, res, next) => {
  try {
    const payments = await paymentService.listPayments(req.user, req.params.bookingId);
    return sendSuccess(res, payments, "Payments loaded");
  } catch (error) {
    return next(error);
  }
};

/**
 * POST /api/payments/webhook - Stripe event receiver (raw body +
 * signature verification). Mounted in app.js BEFORE express.json so
 * the payload stays byte-exact for stripe.webhooks.constructEvent.
 */
const stripeWebhook = async (req, res, next) => {
  try {
    const result = await paymentService.handleWebhook(
      req.body,
      req.headers["stripe-signature"]
    );
    return sendSuccess(res, result, "Webhook processed");
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createCheckout,
  verifyPayment,
  listPayments,
  stripeWebhook,
};
