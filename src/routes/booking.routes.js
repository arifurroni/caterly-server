/**
 * Booking routes - EVERY route requires a verified JWT.
 *
 *   POST   /api/bookings              - create a booking (any logged-in user)
 *   GET    /api/bookings              - list, scoped to the caller:
 *                                         customer -> own bookings
 *                                         manager  -> own + own packages' bookings
 *                                         admin    -> all
 *     query: status=Pending|Confirmed|Cancelled
 *   GET    /api/bookings/:id          - one booking (owner / package manager / admin)
 *   PATCH  /api/bookings/:id/confirm  - confirm (manager/admin, own packages only)
 *   PATCH  /api/bookings/:id/reject   - reject a Pending request (manager/admin, own packages)
 *   PATCH  /api/bookings/:id/event-status - advance the event workflow
 *                                        Confirmed -> Preparation -> In Progress -> Completed
 *                                        (manager/admin, own packages; rules in the service)
 *   PATCH  /api/bookings/:id/cancel   - cancel (own pending booking, or manager/admin)
 *
 * Security notes:
 *   - totalAmount / bookingStatus / paymentStatus / customerId /
 *     managerId are NEVER read from the body - the service derives
 *     them (amount = pricePerPerson * guestCount on the server).
 *   - confirm requires role manager/admin (route + service check),
 *     so a customer can never confirm their own booking.
 */
const express = require("express");
const { validate } = require("../middleware/validate.middleware");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const {
  createBooking,
  listBookings,
  getBooking,
  confirmBooking,
  rejectBooking,
  cancelBooking,
  updateEventStatus,
} = require("../controllers/booking.controller");

const router = express.Router();

// Flat-field rules for the create body. `eventDate` is a string here
// (validate() has no date type) and is parsed/checked in the service.
// amount/statuses/ids are deliberately absent - they cannot be set.
const createSchema = {
  packageId: { type: "string", required: true, maxLength: 64 },
  eventType: { type: "string", required: true, maxLength: 50 },
  eventDate: { type: "string", required: true, maxLength: 40 },
  eventLocation: { type: "string", required: true, minLength: 3, maxLength: 300 },
  guestCount: { type: "number", required: true, min: 1 },
  specialInstructions: { type: "string", maxLength: 2000 },
};

// --- reads (auth required; visibility scoped in the service) ---
router.get("/", requireAuth, listBookings);
router.get("/:id", requireAuth, getBooking);

// --- create (any authenticated customer) ---
router.post("/", requireAuth, validate(createSchema), createBooking);

// --- status transitions ---
router.patch(
  "/:id/confirm",
  requireAuth,
  requireRole("manager", "admin"),
  confirmBooking
);
router.patch(
  "/:id/reject",
  requireAuth,
  requireRole("manager", "admin"),
  rejectBooking
);
// The desired event status is the ONLY thing read from the body -
// which transition is legal is decided in booking.service.
router.patch(
  "/:id/event-status",
  requireAuth,
  requireRole("manager", "admin"),
  validate({ status: { type: "string", required: true, maxLength: 30 } }),
  updateEventStatus
);
router.patch("/:id/cancel", requireAuth, cancelBooking);

module.exports = router;
