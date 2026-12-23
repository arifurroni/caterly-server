/**
 * Health check controller.
 *
 * Controllers only translate between HTTP and the service layer:
 * they do not contain business logic themselves.
 */
import { sendSuccess } from "../utils/api-response.js";
import { getHealthStatus } from "../services/health.service.js";

const getHealth = (req, res) => {
  const status = getHealthStatus();
  return sendSuccess(res, status, "Server is healthy");
};

export { getHealth };
