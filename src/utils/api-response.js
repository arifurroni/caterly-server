/**
 * Reusable API response helpers.
 *
 * Every response in the app uses the same JSON shape so the frontend
 * can handle success and error the same way everywhere:
 *
 *   Success: { success: true,  message: "...", data: ... }
 *   Error:   { success: false, message: "...", errors?: [...] }
 *
 * Usage in a controller:
 *   const { sendSuccess } = require("../utils/api-response");
 *   return sendSuccess(res, { id: 1 }, "Service created", 201);
 *
 * Optional pagination metadata (5th argument) is only included when
 * provided, so existing callers keep the exact same response shape:
 *   return sendSuccess(res, items, "Loaded", 200, { total, page, limit, totalPages });
 */

const sendSuccess = (res, data = null, message = "Success", statusCode = 200, meta = undefined) => {
  const body = {
    success: true,
    message,
    data,
  };

  if (meta !== undefined && meta !== null) {
    body.meta = meta;
  }

  return res.status(statusCode).json(body);
};

const sendError = (res, message = "Something went wrong", statusCode = 500, errors = undefined) => {
  const body = {
    success: false,
    message,
  };

  if (errors && errors.length > 0) {
    body.errors = errors;
  }

  return res.status(statusCode).json(body);
};

module.exports = { sendSuccess, sendError };
