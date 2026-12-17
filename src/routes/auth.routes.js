/**
 * Auth routes - require a valid BetterAuth JWT.
 *
 * GET /api/auth/me        - any logged-in user (admin, manager, customer)
 */
const express = require("express");
const { requireAuth } = require("../middleware/auth.middleware");
const { getMe } = require("../controllers/auth.controller");

const router = express.Router();

router.get("/me", requireAuth, getMe);

module.exports = router;
