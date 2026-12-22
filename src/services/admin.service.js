/**
 * Admin dashboard business logic - platform stats, user management,
 * full package/bookings/transactions views.
 *
 * Scoping rules (enforced here, never by the client):
 *   - every function is only ever reached through a route guarded by
 *     requireRole("admin") - see admin.routes.js
 *   - role/status changes can NEVER touch the caller's own account
 *     (self-change is rejected with 403), so an admin can never lock
 *     themselves out; because an admin must be the actor, at least
 *     one admin always remains (last-admin safe)
 *   - queries reuse the existing services (manager.service joins,
 *     package.service filters) instead of duplicating their logic
 */
const mongoose = require("mongoose");
const Package = require("../models/package.model");
const Booking = require("../models/booking.model");
const Category = require("../models/category.model");
const { ApiError } = require("../utils/api-error");
const { attachDetails, sumAmounts } = require("./manager.service");
const { buildFilter } = require("./package.service");
const { BOOKING_STATUSES } = require("./booking.service");
const analytics = require("./analytics.service");

const ROLES = ["customer", "manager", "admin"];
const USER_STATUSES = ["active", "inactive"];
const PACKAGE_STATUSES = ["published", "draft"];
const PAYMENT_STATUSES = ["Pending", "Paid", "Failed"];

/** The BetterAuth `user` collection (raw driver - no schema there). */
const users = () => mongoose.connection.collection("user");

/** Escape user input before using it as a $regex search. */
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Present a raw user doc as the API shape (missing status = active). */
const presentUser = (doc, bookingCount = 0) => ({
  id: String(doc._id),
  name: doc.name || "",
  email: doc.email || "",
  role: doc.role || "customer",
  status: doc.status === "inactive" ? "inactive" : "active",
  businessName: doc.businessName || "",
  createdAt: doc.createdAt || null,
  bookingCount,
});

const assertValidId = (id) => {
  if (!mongoose.isValidObjectId(String(id))) {
    throw ApiError.notFound("User not found");
  }
  return new mongoose.Types.ObjectId(String(id));
};

/** Load one user by id or throw 404. */
const loadUser = async (id) => {
  const doc = await users().findOne({ _id: assertValidId(id) });
  if (!doc) throw ApiError.notFound("User not found");
  return doc;
};

/* ------------------------------------------------------------------ */
/* Platform statistics                                                 */
/* ------------------------------------------------------------------ */

/**
 * GET /api/admin/overview - real platform-wide statistics.
 * All numbers come from MongoDB aggregations, never from the client.
 */
const getOverview = async () => {
  const [
    statusDistribution,
    roleRows,
    statusRows,
    packageStatusRows,
    categoryCount,
    completedCount,
    gross,
    collected,
    outstanding,
    awaiting,
    recent,
    monthlyRevenue,
    popularPackages,
    managers,
  ] = await Promise.all([
    analytics.bookingStatusDistribution({}),
    users().aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]).toArray(),
    users()
      .aggregate([
        // docs written before the status field existed count as active
        { $group: { _id: { $ifNull: ["$status", "active"] }, count: { $sum: 1 } } },
      ])
      .toArray(),
    Package.aggregate([{ $group: { _id: "$isPublished", count: { $sum: 1 } } }]),
    Category.countDocuments(),
    Booking.countDocuments({ eventStatus: "Completed" }),
    sumAmounts({ bookingStatus: { $ne: "Cancelled" } }),
    sumAmounts({ bookingStatus: { $ne: "Cancelled" }, paymentStatus: "Paid" }),
    sumAmounts({ bookingStatus: "Confirmed", paymentStatus: "Pending" }),
    sumAmounts({
      bookingStatus: "Confirmed",
      paymentStatus: "Pending",
      eventStatus: "Completed",
    }),
    Booking.find().sort({ createdAt: -1 }).limit(5).lean(),
    // chart data - all aggregated server-side (see analytics.service)
    analytics.monthlyRevenue({}),
    analytics.popularPackages({}, 5),
    analytics.bookingsPerManager(),
  ]);

  const bookingStatusCount = Object.fromEntries(
    statusDistribution.map((r) => [r.status, r.count])
  );

  const roleCount = Object.fromEntries(roleRows.map((r) => [r._id || "customer", r.count]));
  const statusCount = Object.fromEntries(statusRows.map((r) => [r._id || "active", r.count]));
  // isPublished is defaulted true on old docs, so null counts as published
  const published =
    (packageStatusRows.find((r) => r._id === true)?.count || 0) +
    (packageStatusRows.find((r) => r._id === null)?.count || 0);
  const drafts = packageStatusRows.find((r) => r._id === false)?.count || 0;

  return {
    users: {
      total: roleRows.reduce((sum, r) => sum + r.count, 0),
      customers: roleCount.customer || 0,
      managers: roleCount.manager || 0,
      admins: roleCount.admin || 0,
      active: statusCount.active || 0,
      inactive: statusCount.inactive || 0,
    },
    packages: {
      total: published + drafts,
      published,
      drafts,
    },
    bookings: {
      total: statusDistribution.reduce((sum, r) => sum + r.count, 0),
      pending: bookingStatusCount.Pending || 0,
      confirmed: bookingStatusCount.Confirmed || 0,
      cancelled: bookingStatusCount.Cancelled || 0,
      completed: completedCount,
    },
    categories: categoryCount,
    revenue: {
      // gross = total platform revenue booked (every non-cancelled
      // booking); collected = money actually received via Stripe
      gross: gross.total,
      collected: collected.total,
      outstanding: outstanding.total,
      awaitingTotal: awaiting.total,
      awaitingCount: awaiting.count,
    },
    // aggregation-based analytics for the dashboard charts
    statusDistribution,
    monthlyRevenue,
    popularPackages,
    managers,
    recentBookings: await attachDetails(recent),
  };
};

/* ------------------------------------------------------------------ */
/* User management (roles + activation)                                */
/* ------------------------------------------------------------------ */

/**
 * GET /api/admin/users?role=&search=&status=
 * role/status are validated against whitelists (400 when invalid),
 * search matches name or email case-insensitively.
 */
const listUsers = async ({ role, search, status } = {}) => {
  if (role !== undefined && role !== "" && !ROLES.includes(role)) {
    throw ApiError.badRequest("Validation failed", [
      `"role" must be one of: ${ROLES.join(", ")}`,
    ]);
  }
  if (status !== undefined && status !== "" && !USER_STATUSES.includes(status)) {
    throw ApiError.badRequest("Validation failed", [
      `"status" must be one of: ${USER_STATUSES.join(", ")}`,
    ]);
  }

  const filter = {};
  if (role) filter.role = role;
  // `$ne: "inactive"` also matches docs that predate the status field
  if (status) filter.status = status === "active" ? { $ne: "inactive" } : "inactive";

  const text = String(search || "").trim();
  if (text) {
    const rx = new RegExp(escapeRegex(text), "i");
    filter.$or = [{ name: rx }, { email: rx }];
  }

  const [docs, countRows] = await Promise.all([
    users()
      .find(filter, {
        projection: {
          name: 1,
          email: 1,
          role: 1,
          status: 1,
          businessName: 1,
          createdAt: 1,
        },
      })
      .sort({ createdAt: -1 })
      .toArray(),
    // one aggregation instead of a query per user
    Booking.aggregate([{ $group: { _id: "$customerId", count: { $sum: 1 } } }]),
  ]);

  const bookingCount = new Map(countRows.map((r) => [String(r._id), r.count]));
  return docs.map((d) => presentUser(d, bookingCount.get(String(d._id)) || 0));
};

/**
 * PATCH /api/admin/users/:id/role - change a user's role.
 * Guards: valid whitelist, never yourself, target must exist.
 */
const changeRole = async (actor, id, role) => {
  if (!ROLES.includes(role)) {
    throw ApiError.badRequest("Validation failed", [
      `"role" must be one of: ${ROLES.join(", ")}`,
    ]);
  }
  if (String(actor.id) === String(id)) {
    throw ApiError.forbidden("You cannot change your own role");
  }
  const target = await loadUser(id); // throws 404

  await users().updateOne({ _id: target._id }, { $set: { role } });
  return presentUser({ ...target, role });
};

/**
 * PATCH /api/admin/users/:id/status - activate/deactivate an account.
 * Guards: valid whitelist, never yourself, target must exist.
 * A deactivated user gets 403 on their very next API request
 * (requireAuth re-reads status from the database).
 */
const changeStatus = async (actor, id, status) => {
  if (!USER_STATUSES.includes(status)) {
    throw ApiError.badRequest("Validation failed", [
      `"status" must be one of: ${USER_STATUSES.join(", ")}`,
    ]);
  }
  if (String(actor.id) === String(id)) {
    throw ApiError.forbidden("You cannot change your own account status");
  }
  const target = await loadUser(id); // throws 404

  await users().updateOne({ _id: target._id }, { $set: { status } });
  return presentUser({ ...target, status });
};

/* ------------------------------------------------------------------ */
/* Packages (all, incl. drafts)                                        */
/* ------------------------------------------------------------------ */

/**
 * GET /api/admin/packages?search=&category=&status=
 * Reuses package.service's buildFilter (published/draft/search/category)
 * and joins the owning manager's display info.
 */
const listPackages = async ({ search, category, status } = {}) => {
  if (status !== undefined && status !== "" && !PACKAGE_STATUSES.includes(status)) {
    throw ApiError.badRequest("Validation failed", [
      `"status" must be one of: ${PACKAGE_STATUSES.join(", ")}`,
    ]);
  }

  const filter = buildFilter({ search, category, includeUnpublished: true });
  // same semantics as the website: a missing isPublished counts as published
  if (status === "published") filter.isPublished = { $ne: false };
  if (status === "draft") filter.isPublished = false;

  const pkgs = await Package.find(filter).sort({ updatedAt: -1 }).lean();

  const managerIds = [...new Set(pkgs.map((p) => p.managerId).filter(Boolean))];
  const managerDocs = managerIds.length
    ? await users()
        .find(
          { _id: { $in: managerIds } },
          { projection: { name: 1, email: 1, businessName: 1 } }
        )
        .toArray()
    : [];
  const managerById = new Map(managerDocs.map((m) => [String(m._id), m]));

  return pkgs.map((p) => {
    const manager = p.managerId ? managerById.get(String(p.managerId)) : null;
    return {
      ...p,
      minimumGuests: p.minGuests, // API field name used by the forms
      manager: manager
        ? {
            id: String(p.managerId),
            name: manager.name || "Manager",
            businessName: manager.businessName || "",
          }
        : null,
    };
  });
};

/* ------------------------------------------------------------------ */
/* Bookings + transactions (platform-wide)                             */
/* ------------------------------------------------------------------ */

/**
 * Turn a free-text search into a Mongo filter over bookings:
 * matches customer/manager (by name or email), package (name or slug),
 * event location and event type.
 */
const resolveBookingSearch = async (search) => {
  const text = String(search || "").trim();
  if (!text) return {};

  const rx = new RegExp(escapeRegex(text), "i");
  const [userDocs, pkgDocs] = await Promise.all([
    users()
      .find({ $or: [{ name: rx }, { email: rx }] }, { projection: { _id: 1 } })
      .limit(200)
      .toArray(),
    Package.find({ $or: [{ name: rx }, { slug: rx }] }, { _id: 1 }).lean(),
  ]);

  const or = [{ eventLocation: rx }, { eventType: rx }];
  const userIds = userDocs.map((u) => u._id);
  const pkgIds = pkgDocs.map((p) => p._id);
  if (userIds.length > 0) {
    or.push({ customerId: { $in: userIds } }, { managerId: { $in: userIds } });
  }
  if (pkgIds.length > 0) or.push({ packageId: { $in: pkgIds } });
  return { $or: or };
};

/**
 * GET /api/admin/bookings?status=&search=
 * Platform-wide booking list with customer + package display info.
 */
const listBookings = async ({ status, search } = {}) => {
  if (status !== undefined && status !== "" && !BOOKING_STATUSES.includes(status)) {
    throw ApiError.badRequest("Validation failed", [
      `"status" must be one of: ${BOOKING_STATUSES.join(", ")}`,
    ]);
  }

  const filter = {};
  if (status) filter.bookingStatus = status;
  Object.assign(filter, await resolveBookingSearch(search));

  const docs = await Booking.find(filter).sort({ createdAt: -1 }).lean();
  return attachDetails(docs); // shared join from manager.service
};

/**
 * GET /api/admin/transactions?paymentStatus=&search=
 * Booking payments platform-wide + global totals (aggregated).
 */
const listTransactions = async ({ paymentStatus, search } = {}) => {
  if (
    paymentStatus !== undefined &&
    paymentStatus !== "" &&
    !PAYMENT_STATUSES.includes(paymentStatus)
  ) {
    throw ApiError.badRequest("Validation failed", [
      `"paymentStatus" must be one of: ${PAYMENT_STATUSES.join(", ")}`,
    ]);
  }

  const filter = {};
  if (paymentStatus) filter.paymentStatus = paymentStatus;
  Object.assign(filter, await resolveBookingSearch(search));

  const [docs, gross, paid, pending, failed] = await Promise.all([
    Booking.find(filter).sort({ createdAt: -1 }).lean(),
    sumAmounts({ bookingStatus: { $ne: "Cancelled" } }),
    sumAmounts({ bookingStatus: { $ne: "Cancelled" }, paymentStatus: "Paid" }),
    sumAmounts({ bookingStatus: { $ne: "Cancelled" }, paymentStatus: "Pending" }),
    sumAmounts({ bookingStatus: { $ne: "Cancelled" }, paymentStatus: "Failed" }),
  ]);

  return {
    transactions: await attachDetails(docs),
    totals: {
      gross,
      paid,
      pending,
      failed,
      // everything a payment can still be collected from
      outstanding: { total: pending.total, count: pending.count },
    },
  };
};

module.exports = {
  getOverview,
  listUsers,
  changeRole,
  changeStatus,
  listPackages,
  listBookings,
  listTransactions,
};
