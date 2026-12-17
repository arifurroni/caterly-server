/**
 * 404 handler for routes that do not exist.
 *
 * Placed after all routes in app.js. If no route matched, we forward a
 * 404 ApiError to the centralized error handler so the response shape
 * stays consistent: { success: false, message: "..." }
 */
const { ApiError } = require("../utils/api-error");

const notFound = (req, res, next) => {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

module.exports = notFound;
