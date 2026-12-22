/**
 * Analytics - MongoDB aggregation pipelines behind the dashboard
 * statistics (manager + admin overviews).
 *
 * Rules of this module:
 *   - every number comes from a $group/$lookup pipeline executed by
 *     MongoDB - nothing is summed in JavaScript from raw documents
 *   - each function takes a `scope` filter (managerId for a manager,
 *     {} for the admin) so scoping stays in the pipeline's $match
 *   - every function returns a stable shape even for an EMPTY
 *     database: fixed status rows, a full zero-filled month window,
 *     and [] for lists - charts can render without special cases
 *
 * Collections (Mongoose defaults): bookings, payments, packages, user.
 */
const mongoose = require("mongoose");
const Booking = require("../models/booking.model");
const Payment = require("../models/payment.model");

const MONTHS_WINDOW = 12;
const MONTH_LABELS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];
const BOOKING_STATUSES = ["Pending", "Confirmed", "Cancelled"];

/** "YYYY-MM" key in UTC - matches $dateToString's default timezone. */
const monthKeyOf = (date) =>
  `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;

/**
 * Booking status distribution: [{ status, count }].
 * The three canonical statuses are always present (0 when nothing
 * matches) so a bar/pie chart has a stable series for empty datasets.
 */
const bookingStatusDistribution = async (scope = {}) => {
  const rows = await Booking.aggregate([
    { $match: scope },
    { $group: { _id: "$bookingStatus", count: { $sum: 1 } } },
  ]);

  const byStatus = new Map(rows.map((row) => [row._id || "Unknown", row.count]));
  const distribution = BOOKING_STATUSES.map((status) => ({
    status,
    count: byStatus.get(status) || 0,
  }));

  // keep any non-canonical value visible instead of silently dropping it
  for (const [status, count] of byStatus) {
    if (!BOOKING_STATUSES.includes(status)) distribution.push({ status, count });
  }
  return distribution;
};

/**
 * Monthly revenue for the last `months` months (default 12), oldest
 * first, ZERO-FILLED so charts show a continuous window:
 *   - revenue / revenueCount: payments actually collected that month
 *     (Payment.status = "Paid", grouped by paidAt)
 *   - booked / bookings: value + count of non-cancelled bookings
 *     CREATED that month (grouped by createdAt)
 * Both series are aggregated server-side; an empty database yields
 * 12 rows of zeros, never [].
 */
const monthlyRevenue = async (scope = {}, months = MONTHS_WINDOW) => {
  const now = new Date();
  // build the window in UTC to line up with $dateToString keys
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (months - 1), 1)
  );

  const [collectedRows, bookedRows] = await Promise.all([
    Payment.aggregate([
      { $match: { ...scope, status: "Paid", paidAt: { $gte: start } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$paidAt" } },
          revenue: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]),
    Booking.aggregate([
      {
        $match: {
          ...scope,
          bookingStatus: { $ne: "Cancelled" },
          createdAt: { $gte: start },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } },
          booked: { $sum: "$totalAmount" },
          count: { $sum: 1 },
        },
      },
    ]),
  ]);

  const collected = new Map(collectedRows.map((row) => [row._id, row]));
  const booked = new Map(bookedRows.map((row) => [row._id, row]));

  const window = [];
  for (let i = months - 1; i >= 0; i--) {
    const date = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)
    );
    const key = monthKeyOf(date);
    const c = collected.get(key);
    const b = booked.get(key);
    window.push({
      month: key,
      label: MONTH_LABELS[date.getUTCMonth()],
      revenue: c ? c.revenue : 0,
      revenueCount: c ? c.count : 0,
      booked: b ? b.booked : 0,
      bookings: b ? b.count : 0,
    });
  }
  return window;
};

/**
 * Most popular packages: [{ packageId, name, slug, category, bookings,
 * guests, revenue }] - top `limit` by booking count (ties broken by
 * non-cancelled revenue), package display fields joined via $lookup.
 * Cancelled bookings count toward popularity but not toward revenue.
 */
const popularPackages = async (scope = {}, limit = 5) => {
  return Booking.aggregate([
    { $match: scope },
    {
      $group: {
        _id: "$packageId",
        bookings: { $sum: 1 },
        guests: { $sum: "$guestCount" },
        revenue: {
          $sum: {
            $cond: [{ $eq: ["$bookingStatus", "Cancelled"] }, 0, "$totalAmount"],
          },
        },
      },
    },
    { $sort: { bookings: -1, revenue: -1 } },
    { $limit: limit },
    {
      $lookup: {
        from: "packages",
        localField: "_id",
        foreignField: "_id",
        as: "pkg",
      },
    },
    { $unwind: { path: "$pkg", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        packageId: { $toString: "$_id" },
        name: { $ifNull: ["$pkg.name", "Removed package"] },
        slug: { $ifNull: ["$pkg.slug", ""] },
        category: { $ifNull: ["$pkg.category", ""] },
        bookings: 1,
        guests: 1,
        revenue: 1,
      },
    },
  ]);
};

/**
 * Total bookings per manager (admin only): starts from the `user`
 * collection so managers with ZERO bookings still appear, then
 * left-joins a grouped booking summary per manager.
 * Bookings whose managerId is null are reported as an explicit
 * "Unassigned" row so the totals always add up to bookings.total.
 */
const bookingsPerManager = async () => {
  const users = mongoose.connection.collection("user");

  const rows = await users
    .aggregate([
      { $match: { role: "manager" } },
      {
        $lookup: {
          from: "bookings",
          let: { managerId: "$_id" },
          pipeline: [
            { $match: { $expr: { $eq: ["$managerId", "$$managerId"] } } },
            {
              $group: {
                _id: null,
                totalBookings: { $sum: 1 },
                pendingBookings: {
                  $sum: { $cond: [{ $eq: ["$bookingStatus", "Pending"] }, 1, 0] },
                },
                revenue: {
                  $sum: {
                    $cond: [
                      { $eq: ["$bookingStatus", "Cancelled"] },
                      0,
                      "$totalAmount",
                    ],
                  },
                },
              },
            },
          ],
          as: "stats",
        },
      },
      { $unwind: { path: "$stats", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          _id: 0,
          managerId: { $toString: "$_id" },
          name: { $ifNull: ["$name", "Manager"] },
          email: { $ifNull: ["$email", ""] },
          businessName: { $ifNull: ["$businessName", ""] },
          totalBookings: { $ifNull: ["$stats.totalBookings", 0] },
          pendingBookings: { $ifNull: ["$stats.pendingBookings", 0] },
          revenue: { $ifNull: ["$stats.revenue", 0] },
        },
      },
      { $sort: { totalBookings: -1, name: 1 } },
    ])
    .toArray();

  // bookings not owned by any manager (managerId null/missing)
  const [unassigned] = await Booking.aggregate([
    { $match: { managerId: null } },
    {
      $group: {
        _id: null,
        totalBookings: { $sum: 1 },
        pendingBookings: {
          $sum: { $cond: [{ $eq: ["$bookingStatus", "Pending"] }, 1, 0] },
        },
        revenue: {
          $sum: {
            $cond: [{ $eq: ["$bookingStatus", "Cancelled"] }, 0, "$totalAmount"],
          },
        },
      },
    },
  ]);
  if (unassigned && unassigned.totalBookings > 0) {
    rows.push({
      managerId: null,
      name: "Unassigned",
      email: "",
      businessName: "",
      totalBookings: unassigned.totalBookings,
      pendingBookings: unassigned.pendingBookings,
      revenue: unassigned.revenue,
    });
  }

  return rows;
};

module.exports = {
  MONTHS_WINDOW,
  bookingStatusDistribution,
  monthlyRevenue,
  popularPackages,
  bookingsPerManager,
};
