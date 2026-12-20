/**
 * Admin controller - thin HTTP layer over admin.service.
 *
 * Route middleware already restricts every handler below to role
 * admin (see admin.routes.js); the service adds its own guards
 * (self-change protection, enum validation, 404s).
 */
const { sendSuccess } = require("../utils/api-response");
const adminService = require("../services/admin.service");

/** GET /api/admin/overview - platform statistics. */
const getOverview = async (req, res, next) => {
  try {
    const overview = await adminService.getOverview();
    return sendSuccess(res, overview, "Overview loaded");
  } catch (error) {
    return next(error);
  }
};

/** GET /api/admin/users?role=&search=&status= - all users. */
const listUsers = async (req, res, next) => {
  try {
    const list = await adminService.listUsers(req.query);
    return sendSuccess(res, list, "Users loaded");
  } catch (error) {
    return next(error);
  }
};

/** PATCH /api/admin/users/:id/role - change a user's role. */
const changeRole = async (req, res, next) => {
  try {
    const user = await adminService.changeRole(req.user, req.params.id, req.body.role);
    return sendSuccess(res, user, "Role updated");
  } catch (error) {
    return next(error);
  }
};

/** PATCH /api/admin/users/:id/status - activate/deactivate. */
const changeStatus = async (req, res, next) => {
  try {
    const user = await adminService.changeStatus(req.user, req.params.id, req.body.status);
    return sendSuccess(res, user, "Status updated");
  } catch (error) {
    return next(error);
  }
};

/** GET /api/admin/packages?search=&category=&status= - all packages. */
const listPackages = async (req, res, next) => {
  try {
    const packages = await adminService.listPackages(req.query);
    return sendSuccess(res, packages, "Packages loaded");
  } catch (error) {
    return next(error);
  }
};

/** GET /api/admin/bookings?status=&search= - all bookings. */
const listBookings = async (req, res, next) => {
  try {
    const bookings = await adminService.listBookings(req.query);
    return sendSuccess(res, bookings, "Bookings loaded");
  } catch (error) {
    return next(error);
  }
};

/** GET /api/admin/transactions?paymentStatus=&search= - payments. */
const listTransactions = async (req, res, next) => {
  try {
    const result = await adminService.listTransactions(req.query);
    return sendSuccess(res, result, "Transactions loaded");
  } catch (error) {
    return next(error);
  }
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
