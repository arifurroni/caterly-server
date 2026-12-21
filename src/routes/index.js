/**
 * Central route registry - mount every feature router here.
 *
 * Current:
 *   GET  /api/health
 *   GET  /api/auth/me           (requires valid JWT)
 *   GET  /api/admin/overview    (requires JWT + role admin)
 *   GET  /api/admin/users       (admin - ?role=&search=&status=)
 *   PATCH /api/admin/users/:id/role   (admin - change role, never self)
 *   PATCH /api/admin/users/:id/status (admin - activate/deactivate, never self)
 *   GET  /api/admin/packages    (admin - all packages incl. drafts)
 *   GET  /api/admin/bookings    (admin - all bookings, ?status=&search=)
 *   GET  /api/admin/transactions(admin - all payments, ?paymentStatus=&search=)
 *   POST/PATCH/DELETE /api/admin/categories (admin - category CRUD)
 *   GET  /api/categories        (public - category list with package counts)
 *   GET  /api/packages          (public - published packages; search/filter/sort/pagination)
 *   GET  /api/packages/:idOrSlug (public - by MongoDB _id or slug)
 *   GET  /api/packages/manager/:managerId (JWT + role manager/admin, own packages only)
 *   POST /api/packages         (JWT + role manager/admin)
 *   PUT  /api/packages/:idOrSlug (JWT + owner/admin)
 *   DELETE /api/packages/:idOrSlug (JWT + owner/admin)
 *   POST /api/contact           (public - validated)
 *   POST /api/newsletter        (public - validated)
 *   POST /api/bookings          (JWT - create; amount/status computed server-side)
 *   GET  /api/bookings          (JWT - customer: own / manager: own+packages / admin: all)
 *   GET  /api/bookings/:id      (JWT - owner / package manager / admin)
 *   PATCH /api/bookings/:id/confirm (JWT + role manager/admin - own packages only)
 *   PATCH /api/bookings/:id/reject  (JWT + role manager/admin - own packages, Pending only)
 *   PATCH /api/bookings/:id/event-status (JWT + role manager/admin - Confirmed ->
 *                                        Preparation -> In Progress -> Completed)
 *   PATCH /api/bookings/:id/cancel  (JWT - own pending booking, or manager/admin)
 *   GET  /api/manager/overview  (JWT + role manager/admin - stats + revenue)
 *   GET  /api/manager/bookings  (JWT + role manager/admin - requests, own packages)
 *   GET  /api/manager/payments  (JWT + role manager/admin - awaiting + history, read-only)
 *   POST /api/payments/checkout  (JWT - start full-amount Stripe Checkout, booking owner)
 *   POST /api/payments/verify    (JWT - server-side payment verification, booking owner)
 *   GET  /api/payments/booking/:bookingId (JWT - payment attempts of a booking)
 *   GET  /api/auth/profile      (JWT - own profile incl. business fields)
 *   PATCH /api/auth/profile     (JWT - own whitelisted business fields)
 *   POST /api/ai/chat           (JWT - Caterly Assistant, read-only Gemini reply)
 *
 * Note: POST /api/payments/webhook (Stripe, signature-verified raw
 * body) is registered directly in app.js BEFORE express.json.
 *
 * Future (examples):
 *   router.use("/services", serviceRoutes);
 */
const express = require("express");
const healthRoutes = require("./health.routes");
const authRoutes = require("./auth.routes");
const adminRoutes = require("./admin.routes");
const packageRoutes = require("./package.routes");
const contactRoutes = require("./contact.routes");
const newsletterRoutes = require("./newsletter.routes");
const bookingRoutes = require("./booking.routes");
const managerRoutes = require("./manager.routes");
const categoryRoutes = require("./category.routes");
const paymentRoutes = require("./payment.routes");
const aiRoutes = require("./ai.routes");

const router = express.Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/admin", adminRoutes);
router.use("/packages", packageRoutes);
router.use("/contact", contactRoutes);
router.use("/newsletter", newsletterRoutes);
router.use("/bookings", bookingRoutes);
router.use("/manager", managerRoutes);
router.use("/categories", categoryRoutes);
router.use("/payments", paymentRoutes);
router.use("/ai", aiRoutes);

module.exports = router;
