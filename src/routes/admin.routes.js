/**
 * Admin routes - example of role-based protection.
 *
 * GET /api/admin/overview   - admin OR manager only (customers get 403)
 */
const express = require("express");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { getOverview } = require("../controllers/admin.controller");

const router = express.Router();

router.get("/overview", requireAuth, requireRole("admin", "manager"), getOverview);

module.exports = router;
