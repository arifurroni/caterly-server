/**
 * Central route registry - mount every feature router here.
 *
 * Current:
 *   GET  /api/health
 *   GET  /api/auth/me           (requires valid JWT)
 *   GET  /api/admin/overview    (requires JWT + role admin/manager)
 *   GET  /api/packages          (public - list with filters)
 *   GET  /api/packages/:slug    (public - single package)
 *   POST /api/contact           (public - validated)
 *   POST /api/newsletter        (public - validated)
 *
 * Future (examples):
 *   router.use("/services", serviceRoutes);
 *   router.use("/bookings", bookingRoutes);
 *   router.use("/payments", paymentRoutes);
 */
const express = require("express");
const healthRoutes = require("./health.routes");
const authRoutes = require("./auth.routes");
const adminRoutes = require("./admin.routes");
const packageRoutes = require("./package.routes");
const contactRoutes = require("./contact.routes");
const newsletterRoutes = require("./newsletter.routes");

const router = express.Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/admin", adminRoutes);
router.use("/packages", packageRoutes);
router.use("/contact", contactRoutes);
router.use("/newsletter", newsletterRoutes);

module.exports = router;
