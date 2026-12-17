/**
 * Health check controller.
 *
 * Controllers only translate between HTTP and the service layer:
 * they do not contain business logic themselves.
 */
const { sendSuccess } = require("../utils/api-response");
const { getHealthStatus } = require("../services/health.service");

const getHealth = (req, res) => {
  const status = getHealthStatus();
  return sendSuccess(res, status, "Server is healthy");
};

module.exports = { getHealth };
