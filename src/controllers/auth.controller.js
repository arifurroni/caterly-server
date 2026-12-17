/**
 * Auth controller - endpoints about the logged-in user.
 *
 * Everything here comes from `req.user`, which the auth middleware
 * built from the VERIFIED JWT. The client cannot influence it.
 */
const { sendSuccess } = require("../utils/api-response");

/**
 * GET /api/auth/me
 * Returns the verified profile of the caller.
 */
const getMe = (req, res) => {
  return sendSuccess(res, req.user, "Profile loaded from verified token");
};

module.exports = { getMe };
