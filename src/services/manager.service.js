/**
 * Manager dashboard business logic - statistics, revenue, booking
 * requests and payment views for the packages a manager owns.
 *
 * Scoping rules (enforced here, never by the client):
 *   - a manager only ever sees bookings whose managerId is THEIR id
 *     (bookings they made as a customer are not "their" requests)
 *   - admins see everything
 *   - revenue only counts non-cancelled bookings; "collected" is
 *     whatever paymentStatus says - managers can NEVER flip a payment
 *     to Paid (no mutation endpoint exists; only a future backend
 *     payment flow may do that)
 */
const mongoose = require("mongoose");
const Booking = require("../models/booking.model");
const Package = require("../models/package.model");
const { ApiError } = require("../utils/api-error");
const { presentBooking } = require("./booking.service");
const analytics = require("./analytics.service");

const BOOKING_STATUSES = ["Pending", "Confirmed", "Cancelled"];

/** Mongo filter for "bookings this manager is responsible for". */
const bookingScope = (user) =>
  user.role === "admin"
    ? {}
    : { managerId: new mongoose.Types.ObjectId(String(user.id)) };

/** Mongo filter for the manager's own packages. */
const packageScope = (user) =>
  user.role === "admin" ? {} : { managerId: user.id };

/** Sum + count of totalAmount for a filter (aggregation, not in-memory). */
const sumAmounts = async (filter) => {
  const [row] = await Booking.aggregate([
    { $match: filter },
    { $group: { _id: null, total: { $sum: "$totalAmount" }, count: { $sum: 1 } } },
  ]);
  return row ? { total: row.total, count: row.count } : { total: 0, count: 0 };
};

/**
 * Attach display info to lean bookings:
 *   customer -> { id, name, email }   (from the `user` collection)
 *   package  -> { id, name, slug }    (from `packages`)
 * plus the normalized eventStatus from booking.service.
 */
const attachDetails = async (bookings) => {
  if (bookings.length === 0) return [];

  const customerIds = [...new Set(bookings.map((b) => b.customerId))];
  const packageIds = [...new Set(bookings.map((b) => b.packageId))];

  const [users, packages] = await Promise.all([
    mongoose.connection
      .collection("user")
      .find({ _id: { $in: customerIds } }, { projection: { name: 1, email: 1 } })
      .toArray(),
    Package.find({ _id: { $in: packageIds } }, "name slug").lean(),
  ]);

  const userById = new Map(users.map((u) => [String(u._id), u]));
  const pkgById = new Map(packages.map((p) => [String(p._id), p]));

  return bookings.map((b) => {
    const customer = userById.get(String(b.customerId));
    const pkg = pkgById.get(String(b.packageId));
    return {
      ...presentBooking(b),
      customer: customer
        ? { id: String(b.customerId), name: customer.name || "Customer", email: customer.email || "" }
        : { id: String(b.customerId), name: "Customer", email: "" },
      package: pkg
        ? { id: String(b.packageId), name: pkg.name, slug: pkg.slug }
        : { id: String(b.packageId), name: "Package", slug: "" },
    };
  });
};

/**
 * GET /api/manager/overview - dashboard statistics + revenue.
 * Everything is computed by the backend from the manager's own
 * packages/bookings (no client-supplied numbers).
 */
const getOverview = async (user) => {
  const scope = bookingScope(user);
  const pkgs = packageScope(user);

  const [
    totalPackages,
    publishedPackages,
    pendingCount,
    confirmedCount,
    cancelledCount,
    prepCount,
    progressCount,
    completedCount,
    activeAmounts,
    paidAmounts,
    outstandingAmounts,
    completedUnpaidAmounts,
    recentPending,
    statusDistribution,
    monthlyRevenue,
    popularPackages,
  ] = await Promise.all([
    Package.countDocuments(pkgs),
    Package.countDocuments({ ...pkgs, isPublished: { $ne: false } }),
    Booking.countDocuments({ ...scope, bookingStatus: "Pending" }),
    Booking.countDocuments({ ...scope, bookingStatus: "Confirmed" }),
    Booking.countDocuments({ ...scope, bookingStatus: "Cancelled" }),
    Booking.countDocuments({ ...scope, bookingStatus: "Confirmed", eventStatus: "Preparation" }),
    Booking.countDocuments({ ...scope, bookingStatus: "Confirmed", eventStatus: "In Progress" }),
    Booking.countDocuments({ ...scope, bookingStatus: "Confirmed", eventStatus: "Completed" }),
    // booked value of everything not cancelled
    sumAmounts({ ...scope, bookingStatus: { $ne: "Cancelled" } }),
    // money actually collected (paymentStatus is backend-owned)
    sumAmounts({ ...scope, paymentStatus: "Paid", bookingStatus: { $ne: "Cancelled" } }),
    // confirmed bookings whose payment is still pending (revenue outstanding)
    sumAmounts({ ...scope, bookingStatus: "Confirmed", paymentStatus: "Pending" }),
    // COMPLETED events whose payment is still pending (the actual
    // "awaiting payment" queue - requirement: completed bookings only)
    sumAmounts({
      ...scope,
      bookingStatus: "Confirmed",
      paymentStatus: "Pending",
      eventStatus: "Completed",
    }),
    Booking.find({ ...scope, bookingStatus: "Pending" })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean(),
    // aggregation-based analytics (scoped to this manager, or all
    // bookings/packages when an admin opens the manager overview)
    analytics.bookingStatusDistribution(scope),
    analytics.monthlyRevenue(scope),
    analytics.popularPackages(scope),
  ]);

  return {
    stats: {
      totalPackages,
      publishedPackages,
      totalBookings: pendingCount + confirmedCount + cancelledCount,
      pendingRequests: pendingCount,
      confirmedEvents: confirmedCount,
      cancelledBookings: cancelledCount,
      // Confirmed-phase events with no stored eventStatus yet (legacy)
      events: {
        Confirmed: Math.max(0, confirmedCount - prepCount - progressCount - completedCount),
        Preparation: prepCount,
        InProgress: progressCount,
        Completed: completedCount,
      },
      awaitingPaymentCount: completedUnpaidAmounts.count,
    },
    revenue: {
      booked: activeAmounts.total,
      collected: paidAmounts.total,
      outstanding: outstandingAmounts.total,
    },
    // structured stats for charts (all aggregated by MongoDB)
    statusDistribution,
    monthlyRevenue,
    popularPackages,
    recentRequests: await attachDetails(recentPending),
  };
};

/**
 * GET /api/manager/bookings?status= - booking requests for the
 * manager's own packages, with customer + package display info.
 */
const getManagerBookings = async (user, query = {}) => {
  const filter = bookingScope(user);

  const status = query.status !== undefined && query.status !== "" ? String(query.status) : null;
  if (status) {
    if (!BOOKING_STATUSES.includes(status)) {
      throw ApiError.badRequest("Validation failed", [
        `"status" must be one of: ${BOOKING_STATUSES.join(", ")}`,
      ]);
    }
    filter.bookingStatus = status;
  }

  const bookings = await Booking.find(filter).sort({ createdAt: -1 }).lean();
  return attachDetails(bookings);
};

/**
 * GET /api/manager/payments - completed bookings awaiting payment
 * plus payment history and revenue totals. READ-ONLY: there is no
 * endpoint that marks a booking as Paid (backend-only transition).
 */
const getManagerPayments = async (user) => {
  const scope = bookingScope(user);

  const [awaitingRaw, historyRaw, completedUnpaid, paidAmounts, outstandingAmounts] =
    await Promise.all([
      // completed bookings awaiting payment (event workflow finished,
      // backend has not recorded a payment yet)
      Booking.find({
        ...scope,
        bookingStatus: "Confirmed",
        paymentStatus: "Pending",
        eventStatus: "Completed",
      })
        .sort({ eventDate: 1 })
        .lean(),
      Booking.find({ ...scope, paymentStatus: "Paid", bookingStatus: { $ne: "Cancelled" } })
        .sort({ updatedAt: -1 })
        .lean(),
      sumAmounts({
        ...scope,
        bookingStatus: "Confirmed",
        paymentStatus: "Pending",
        eventStatus: "Completed",
      }),
      sumAmounts({ ...scope, paymentStatus: "Paid", bookingStatus: { $ne: "Cancelled" } }),
      // revenue outstanding = every confirmed booking not yet paid
      // (matches overview.revenue.outstanding)
      sumAmounts({ ...scope, bookingStatus: "Confirmed", paymentStatus: "Pending" }),
    ]);

  const [awaitingPayment, history] = await Promise.all([
    attachDetails(awaitingRaw),
    attachDetails(historyRaw),
  ]);

  return {
    awaitingPayment,
    history,
    totals: {
      collected: paidAmounts.total,
      outstanding: outstandingAmounts.total,
      awaitingCount: completedUnpaid.count,
      awaitingTotal: completedUnpaid.total,
      historyCount: history.length,
    },
  };
};

module.exports = {
  getOverview,
  getManagerBookings,
  getManagerPayments,
  // shared helpers (admin.service reuses them instead of duplicating joins)
  attachDetails,
  sumAmounts,
};
