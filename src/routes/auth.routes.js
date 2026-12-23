/**
 * Auth routes - require a valid BetterAuth JWT.
 *
 * GET   /api/auth/me      - any logged-in user (admin, manager, customer)
 * GET   /api/auth/profile - full profile incl. business fields (own only)
 * PATCH /api/auth/profile - update business fields (own only; whitelisted)
 */
import express from "express";
import { validate } from "../middleware/validate.middleware.js";
import { requireAuth } from "../middleware/auth.middleware.js";
import { getMe, getProfile, updateProfile } from "../controllers/auth.controller.js";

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

export default router;
