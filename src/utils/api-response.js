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
 */

const sendSuccess = (res, data = null, message = "Success", statusCode = 200) => {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
  });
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
