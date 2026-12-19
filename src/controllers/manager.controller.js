/**
 * Manager controller - thin HTTP layer over manager.service.
 *
 * Route middleware already restricts these to role manager/admin;
 * the service further scopes every query to the caller's own
 * packages/bookings (admins see everything).
 */
const { sendSuccess } = require("../utils/api-response");
const managerService = require("../services/manager.service");

/** GET /api/manager/overview - statistics + revenue for the dashboard. */
const getOverview = async (req, res, next) => {
  try {
    const overview = await managerService.getOverview(req.user);
    return sendSuccess(res, overview, "Overview loaded");
  } catch (error) {
    return next(error);
  }
};

/** GET /api/manager/bookings?status= - booking requests (own packages). */
const listBookings = async (req, res, next) => {
  try {
    const bookings = await managerService.getManagerBookings(req.user, req.query);
    return sendSuccess(res, bookings, "Bookings loaded");
  } catch (error) {
    return next(error);
  }
};

/** GET /api/manager/payments - awaiting payment + history (read-only). */
const getPayments = async (req, res, next) => {
  try {
    const payments = await managerService.getManagerPayments(req.user);
    return sendSuccess(res, payments, "Payments loaded");
  } catch (error) {
    return next(error);
  }
};

module.exports = { getOverview, listBookings, getPayments };
