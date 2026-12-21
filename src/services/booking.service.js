/**
 * Booking business logic - the single source of truth for creating,
 * viewing and changing bookings.
 *
 * Rules enforced here (the request body is NEVER trusted for these):
 *   - the customer is the verified JWT user (req.user.id)
 *   - the package must exist and be published
 *   - guestCount must be a whole number >= the package's minGuests
 *     (and <= maxGuests when the package sets one)
 *   - eventDate must be a real date that is not in the past
 *   - totalAmount = pricePerPerson * guestCount, computed HERE
 *   - every new booking starts bookingStatus "Pending" /
 *     paymentStatus "Pending"
 *   - visibility: customers see only their own bookings, managers
 *     their own + their packages' bookings, admins everything
 *   - only managers/admins can confirm, and customers can only
 *     cancel their OWN bookings while still Pending
 */
const mongoose = require("mongoose");
const Booking = require("../models/booking.model");
const Package = require("../models/package.model");
const { ApiError } = require("../utils/api-error");

const { EVENT_TYPES } = Booking;
const BOOKING_STATUSES = ["Pending", "Confirmed", "Cancelled"];

// --- event workflow (only the backend moves bookings through it) ---
const EVENT_STATUSES = ["Confirmed", "Preparation", "In Progress", "Completed"];
// Allowed single-step forward transitions; anything else is a 409.
const EVENT_TRANSITIONS = {
  Confirmed: "Preparation",
  Preparation: "In Progress",
  "In Progress": "Completed",
};

/**
 * API shape for one booking: adds a normalized `eventStatus`
 * (a Confirmed booking with no stored value reads as "Confirmed";
 * Pending/Cancelled bookings have no event phase -> null).
 */
const present = (booking) => ({
  ...booking,
  eventStatus:
    booking.bookingStatus === "Confirmed"
      ? booking.eventStatus || "Confirmed"
      : null,
});

const pad = (n) => String(n).padStart(2, "0");

/**
 * Parse + validate an event date.
 * Accepts the form's "YYYY-MM-DD" (compared against TODAY as a local
 * date string, so no timezone can push a past date into the future)
 * or any full date string. Throws 400 when unparseable or in the past.
 *
 * Date-only values are stored as UTC midnight of that calendar day so
 * every visitor's browser renders the same day regardless of timezone
 * (the UI formats eventDate with timeZone: "UTC").
 */
const parseEventDate = (value) => {
  const raw = String(value ?? "").trim();
  if (!raw) {
    throw ApiError.badRequest("Validation failed", ['"eventDate" is required']);
  }

  const dateOnly = /^(\d{4}-\d{2}-\d{2})/.exec(raw);

  if (dateOnly) {
    const key = dateOnly[1];
    const parsed = new Date(`${key}T00:00:00.000Z`); // calendar day, tz-independent
    if (Number.isNaN(parsed.getTime())) {
      throw ApiError.badRequest("Validation failed", ['"eventDate" is not a valid date']);
    }

    const now = new Date();
    const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    if (key < todayKey) {
      throw ApiError.badRequest("Validation failed", ["Event date cannot be in the past"]);
    }
    return parsed;
  }

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw ApiError.badRequest("Validation failed", ['"eventDate" is not a valid date']);
  }

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (parsed < startOfToday) {
    throw ApiError.badRequest("Validation failed", ["Event date cannot be in the past"]);
  }
  return parsed;
};

/** Load one booking by id or throw 404 (invalid ids never leak). */
const loadBooking = async (id) => {
  if (!mongoose.isValidObjectId(String(id))) {
    throw ApiError.notFound("Booking not found");
  }
  const booking = await Booking.findById(id).lean();
  if (!booking) {
    throw ApiError.notFound("Booking not found");
  }
  return booking;
};

/** Who may SEE a booking: its customer, its package's manager, an admin. */
const assertCanView = (user, booking) => {
  const isCustomer = String(booking.customerId) === user.id;
  const isPackageManager = booking.managerId && String(booking.managerId) === user.id;
  const isAdmin = user.role === "admin";

  if (!isCustomer && !isPackageManager && !isAdmin) {
    throw ApiError.forbidden("You are not allowed to access this booking");
  }
};

/**
 * Create a booking for the authenticated customer.
 *
 * Only the six form fields are read from `body` - amount, statuses,
 * customerId and managerId are derived here, so a tampered request
 * (e.g. { totalAmount: 1, bookingStatus: "Confirmed" }) has no effect.
 */
const createBooking = async (customerId, body) => {
  const packageId = String(body.packageId ?? "").trim();
  if (!mongoose.isValidObjectId(packageId)) {
    throw ApiError.badRequest("Validation failed", ['"packageId" must be a valid package id']);
  }

  // Bookings only exist for published packages the public site can see
  const pkg = await Package.findOne({ _id: packageId, isPublished: { $ne: false } }).lean();
  if (!pkg) {
    throw ApiError.notFound("Package not found");
  }

  // --- guest count vs the package's minimum (spec requirement) ---
  const guestCount = Number(body.guestCount);
  if (!Number.isInteger(guestCount) || guestCount < 1) {
    throw ApiError.badRequest("Validation failed", [
      '"guestCount" must be a whole number of at least 1',
    ]);
  }
  if (guestCount < pkg.minGuests) {
    throw ApiError.badRequest("Guest count too low", [
      `This package needs at least ${pkg.minGuests} guests (you asked for ${guestCount})`,
    ]);
  }
  if (pkg.maxGuests > 0 && guestCount > pkg.maxGuests) {
    throw ApiError.badRequest("Guest count too high", [
      `This package serves up to ${pkg.maxGuests} guests (you asked for ${guestCount})`,
    ]);
  }

  // --- event type ---
  const eventType = String(body.eventType ?? "").trim().toLowerCase();
  if (!EVENT_TYPES.includes(eventType)) {
    throw ApiError.badRequest("Validation failed", [
      `"eventType" must be one of: ${EVENT_TYPES.join(", ")}`,
    ]);
  }

  // --- event date (validated against the past) ---
  const eventDate = parseEventDate(body.eventDate);

  const eventLocation = String(body.eventLocation ?? "").trim();
  const specialInstructions =
    typeof body.specialInstructions === "string" ? body.specialInstructions.trim() : "";

  // --- THE amount: computed on the server, client value ignored ---
  const totalAmount = pkg.pricePerPerson * guestCount;

  const created = await Booking.create({
    packageId: pkg._id,
    customerId, // from the verified JWT
    managerId: pkg.managerId || null, // from the package document
    eventType,
    eventDate,
    eventLocation,
    guestCount,
    specialInstructions,
    totalAmount,
    bookingStatus: "Pending", // initial status per spec
    paymentStatus: "Pending", // initial status per spec
  });

  return created.toObject();
};

/**
 * List bookings, scoped by the verified user's role:
 *   customer -> only bookings they made
 *   manager  -> bookings they made + bookings of their own packages
 *   admin    -> all bookings
 * Optional ?status=Pending|Confirmed|Cancelled filter.
 */
const listBookings = async (user, query = {}) => {
  let filter;

  if (user.role === "admin") {
    filter = {};
  } else if (user.role === "manager") {
    filter = { $or: [{ customerId: user.id }, { managerId: user.id }] };
  } else {
    filter = { customerId: user.id };
  }

  const status = query.status !== undefined && query.status !== "" ? String(query.status) : null;
  if (status) {
    if (!BOOKING_STATUSES.includes(status)) {
      throw ApiError.badRequest("Validation failed", [
        `"status" must be one of: ${BOOKING_STATUSES.join(", ")}`,
      ]);
    }
    filter.bookingStatus = status;
  }

  return Booking.find(filter).sort({ createdAt: -1 }).lean().then((rows) => rows.map(present));
};

/** One booking, but only for its customer / its manager / an admin. */
const getBookingById = async (user, id) => {
  const booking = await loadBooking(id);
  assertCanView(user, booking);
  return present(booking);
};

/**
 * Confirm a booking. The route already restricts this to
 * manager/admin roles, and here we additionally require that the
 * booking belongs to THIS manager (admins may confirm anything).
 * Customers can never reach this function.
 */
const confirmBooking = async (user, id) => {
  const booking = await loadBooking(id);

  const isPackageManager = booking.managerId && String(booking.managerId) === user.id;
  const isAdmin = user.role === "admin";
  if (!isPackageManager && !isAdmin) {
    throw ApiError.forbidden("You can only confirm bookings for your own packages");
  }

  if (booking.bookingStatus === "Confirmed") {
    throw ApiError.conflict("Booking is already confirmed");
  }
  if (booking.bookingStatus === "Cancelled") {
    throw ApiError.conflict("A cancelled booking cannot be confirmed");
  }

  const updated = await Booking.findByIdAndUpdate(
    booking._id,
    // Accepting a request also starts the event workflow at "Confirmed"
    { $set: { bookingStatus: "Confirmed", eventStatus: "Confirmed" } },
    { new: true }
  ).lean();

  return present(updated);
};

/**
 * Reject a pending booking request (manager/admin, own packages only).
 * Reuses the "Cancelled" status so customers see one consistent state
 * in their dashboard; only Pending requests can be rejected.
 */
const rejectBooking = async (user, id) => {
  const booking = await loadBooking(id);

  const isPackageManager = booking.managerId && String(booking.managerId) === user.id;
  const isAdmin = user.role === "admin";
  if (!isPackageManager && !isAdmin) {
    throw ApiError.forbidden("You can only reject bookings for your own packages");
  }

  if (booking.bookingStatus !== "Pending") {
    throw ApiError.conflict("Only pending requests can be rejected");
  }

  const updated = await Booking.findByIdAndUpdate(
    booking._id,
    { $set: { bookingStatus: "Cancelled", eventStatus: null } },
    { new: true }
  ).lean();

  return present(updated);
};

/**
 * Move a confirmed booking's event one step forward:
 *   Confirmed -> Preparation -> In Progress -> Completed
 *
 * The transition map lives HERE (never in the client): managers can
 * only move bookings of their own packages, only one step at a time,
 * and only while the booking itself is Confirmed.
 */
const updateEventStatus = async (user, id, status) => {
  const target = String(status ?? "").trim();
  if (!EVENT_STATUSES.includes(target) || target === "Confirmed") {
    throw ApiError.badRequest("Validation failed", [
      `"status" must be one of: ${EVENT_STATUSES.slice(1).join(", ")}`,
    ]);
  }

  const booking = await loadBooking(id);

  const isPackageManager = booking.managerId && String(booking.managerId) === user.id;
  const isAdmin = user.role === "admin";
  if (!isPackageManager && !isAdmin) {
    throw ApiError.forbidden("You can only manage events for your own packages");
  }

  if (booking.bookingStatus !== "Confirmed") {
    throw ApiError.conflict(
      "Only confirmed bookings take part in the event workflow"
    );
  }

  const current = booking.eventStatus || "Confirmed";
  const allowed = EVENT_TRANSITIONS[current];

  if (target === current) {
    throw ApiError.conflict(`Event is already in "${current}"`);
  }
  if (target !== allowed) {
    throw ApiError.conflict(
      `Events move one step at a time: ${EVENT_STATUSES.join(" -> ")} (cannot go from "${current}" to "${target}")`
    );
  }

  const updated = await Booking.findByIdAndUpdate(
    booking._id,
    { $set: { eventStatus: target } },
    { new: true }
  ).lean();

  return present(updated);
};

/**
 * Cancel a booking.
 *   - customers: ONLY their own booking, and ONLY while it is Pending
 *   - managers:  only bookings of their own packages
 *   - admins:    any booking
 */
const cancelBooking = async (user, id) => {
  const booking = await loadBooking(id);

  if (booking.bookingStatus === "Cancelled") {
    throw ApiError.conflict("Booking is already cancelled");
  }

  const isCustomer = String(booking.customerId) === user.id;

  if (isCustomer) {
    // Own booking - but only while it is still Pending
    if (booking.bookingStatus !== "Pending") {
      throw ApiError.conflict("Only pending bookings can be cancelled");
    }
  } else {
    const isPackageManager = booking.managerId && String(booking.managerId) === user.id;
    const isAdmin = user.role === "admin";
    if (!isPackageManager && !isAdmin) {
      throw ApiError.forbidden("You are not allowed to cancel this booking");
    }
  }

  return Booking.findByIdAndUpdate(
    booking._id,
    // A cancelled booking has no active event phase
    { $set: { bookingStatus: "Cancelled", eventStatus: null } },
    { new: true }
  ).lean();
};

module.exports = {
  createBooking,
  listBookings,
  getBookingById,
  confirmBooking,
  rejectBooking,
  cancelBooking,
  updateEventStatus,
  EVENT_STATUSES,
  BOOKING_STATUSES, // shared with admin.service (status filter validation)
  presentBooking: present,
  // shared with payment.service (load + visibility rules, no duplication)
  loadBooking,
  assertCanView,
};
