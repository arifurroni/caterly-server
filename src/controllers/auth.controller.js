/**
 * Auth controller - endpoints about the logged-in user.
 *
 * Everything here comes from `req.user`, which the auth middleware
 * built from the VERIFIED JWT. The client cannot influence it.
 */
const { sendSuccess } = require("../utils/api-response");
const userService = require("../services/user.service");

/**
 * GET /api/auth/me
 * Returns the verified profile of the caller.
 */
const getMe = (req, res) => {
  return sendSuccess(res, req.user, "Profile loaded from verified token");
};

/**
 * GET /api/auth/profile
 * Full profile of the CALLER (id from the token, never the body),
 * including the business fields managers edit in their dashboard.
 */
const getProfile = async (req, res, next) => {
  try {
    const profile = await userService.getProfile(req.user.id);
    return sendSuccess(res, profile, "Profile loaded");
  } catch (error) {
    return next(error);
  }
};

/**
 * PATCH /api/auth/profile
 * Updates the caller's whitelisted business fields only.
 */
const updateProfile = async (req, res, next) => {
  try {
    const profile = await userService.updateProfile(req.user.id, req.body);
    return sendSuccess(res, profile, "Profile updated");
  } catch (error) {
    return next(error);
  }
};

module.exports = { getMe, getProfile, updateProfile };
