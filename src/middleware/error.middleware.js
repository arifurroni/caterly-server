/**
 * Centralized error handler.
 *
 * Express recognizes this middleware by its 4 parameters (err, req, res, next).
 * Every error in the app ends up here - controllers just `throw` or call
 * next(err), and this one place decides what the client sees.
 *
 * It also translates common MongoDB / Mongoose / body-parser errors into
 * friendly messages, and hides stack traces in production.
 */
const { sendError } = require("../utils/api-response");

const errorHandler = (err, req, res, next) => {
  // If headers were already sent, delegate to Express's default handler
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.statusCode || err.status || 500;
  let message = err.message || "Internal server error";
  let errors = Array.isArray(err.errors) ? err.errors : [];

  // --- Mongoose: invalid ObjectId (e.g. /api/services/abc) ---
  if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid value for "${err.path}"`;
    errors = [];
  }

  // --- Mongoose: document validation failed ---
  if (err.name === "ValidationError") {
    statusCode = 400;
    message = "Validation failed";
    errors = Object.values(err.errors || {}).map((e) => e.message);
  }

  // --- MongoDB: duplicate key (unique index, e.g. same email twice) ---
  if (err.code === 11000) {
    statusCode = 409;
    const field = Object.keys(err.keyValue || {})[0] || "field";
    message = `A record with this ${field} already exists`;
    errors = [];
  }

  // --- body-parser: malformed JSON in the request body ---
  if (err.type === "entity.parse.failed") {
    statusCode = 400;
    message = "Invalid JSON in request body";
    errors = [];
  }

  // --- body-parser: payload too large ---
  if (err.type === "entity.too.large") {
    statusCode = 413;
    message = "Request body is too large";
    errors = [];
  }

  // Unexpected server errors (500) get logged for debugging
  if (statusCode >= 500) {
    console.error("💥 Unhandled error:", err);
  }

  // Stack traces are never sent to the client (they are logged above instead)
  return sendError(res, message, statusCode, errors);
};

module.exports = errorHandler;
