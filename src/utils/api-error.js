/**
 * ApiError - a custom error class for expected (operational) errors.
 *
 * Instead of throwing plain Error objects everywhere, controllers and
 * middleware throw ApiError with an HTTP status code. The centralized
 * error handler in middleware/error.middleware.js catches it and sends
 * a clean JSON response to the client.
 *
 * Usage:
 *   const { ApiError } = require("../utils/api-error");
 *   throw ApiError.notFound("Service not found");
 *   throw ApiError.badRequest("Invalid data", ["name is required"]);
 */
class ApiError extends Error {
  constructor(statusCode, message = "Something went wrong", errors = []) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors; // optional array of field-level messages
    this.isOperational = true; // helps distinguish expected errors from bugs
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message, errors) {
    return new ApiError(400, message, errors);
  }

  static unauthorized(message = "Unauthorized") {
    return new ApiError(401, message);
  }

  static forbidden(message = "Forbidden") {
    return new ApiError(403, message);
  }

  static notFound(message = "Resource not found") {
    return new ApiError(404, message);
  }

  static conflict(message = "Resource already exists") {
    return new ApiError(409, message);
  }

  static internal(message = "Internal server error") {
    return new ApiError(500, message);
  }
}

module.exports = { ApiError };
