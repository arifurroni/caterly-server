/**
 * Auth routes - require a valid BetterAuth JWT.
 *
 * GET   /api/auth/me      - any logged-in user (admin, manager, customer)
 * GET   /api/auth/profile - full profile incl. business fields (own only)
 * PATCH /api/auth/profile - update business fields (own only; whitelisted)
 */
const express = require("express");
const { validate } = require("../middleware/validate.middleware");
const { requireAuth } = require("../middleware/auth.middleware");
const { getMe, getProfile, updateProfile } = require("../controllers/auth.controller");

const router = express.Router();

// Business profile fields - lengths mirror the DB expectations;
// `role`/`email` are not accepted (never updatable through this route).
const profileSchema = {
  businessName: { type: "string", maxLength: 120 },
  businessPhone: { type: "string", maxLength: 40 },
  businessAddress: { type: "string", maxLength: 300 },
  businessDescription: { type: "string", maxLength: 1000 },
};

router.get("/me", requireAuth, getMe);
router.get("/profile", requireAuth, getProfile);
router.patch("/profile", requireAuth, validate(profileSchema), updateProfile);

module.exports = router;
