/**
 * Booking controller - thin HTTP layer over booking.service.
 *
 * Authorization lives in the service (and in the route middleware):
 *   - customers can create bookings and cancel only their OWN pending ones
 *   - managers/admins confirm bookings (own packages only, admins all)
 *   - everyone can only read bookings they are allowed to see
 */
const { sendSuccess } = require("../utils/api-response");
const bookingService = require("../services/booking.service");

/** POST /api/bookings - create a booking for the logged-in customer. */
const createBooking = async (req, res, next) => {
  try {
    const booking = await bookingService.createBooking(req.user.id, req.body);
    return sendSuccess(
      res,
      booking,
      "Booking requested! Your event is reserved as Pending until the manager confirms it.",
      201
    );
  } catch (error) {
    return next(error);
  }
};

/** GET /api/bookings - role-scoped list (?status=Pending|Confirmed|Cancelled). */
const listBookings = async (req, res, next) => {
  try {
    const bookings = await bookingService.listBookings(req.user, req.query);
    return sendSuccess(res, bookings, "Bookings loaded");
  } catch (error) {
    return next(error);
  }
};

/** GET /api/bookings/:id - one booking (owner / package manager / admin). */
const getBooking = async (req, res, next) => {
  try {
    const booking = await bookingService.getBookingById(req.user, req.params.id);
    return sendSuccess(res, booking, "Booking loaded");
  } catch (error) {
    return next(error);
  }
};

/** PATCH /api/bookings/:id/confirm - manager/admin only (never customers). */
const confirmBooking = async (req, res, next) => {
  try {
    const booking = await bookingService.confirmBooking(req.user, req.params.id);
    return sendSuccess(res, booking, "Booking confirmed");
  } catch (error) {
    return next(error);
  }
};

/** PATCH /api/bookings/:id/reject - manager/admin, own packages, Pending only. */
const rejectBooking = async (req, res, next) => {
  try {
    const booking = await bookingService.rejectBooking(req.user, req.params.id);
    return sendSuccess(res, booking, "Booking request rejected");
  } catch (error) {
    return next(error);
  }
};

/**
 * PATCH /api/bookings/:id/event-status - move the event one step
 * forward (Confirmed -> Preparation -> In Progress -> Completed).
 * The transition rules live in the service; the body only says the
 * desired status.
 */
const updateEventStatus = async (req, res, next) => {
  try {
    const booking = await bookingService.updateEventStatus(
      req.user,
      req.params.id,
      req.body?.status
    );
    return sendSuccess(res, booking, "Event status updated");
  } catch (error) {
    return next(error);
  }
};

/** PATCH /api/bookings/:id/cancel - own pending booking, or manager/admin. */
const cancelBooking = async (req, res, next) => {
  try {
    const booking = await bookingService.cancelBooking(req.user, req.params.id);
    return sendSuccess(res, booking, "Booking cancelled");
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  createBooking,
  listBookings,
  getBooking,
  confirmBooking,
  rejectBooking,
  cancelBooking,
  updateEventStatus,
};
