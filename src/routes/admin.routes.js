/**
 * Admin routes - admin-only API for the Caterly Admin Dashboard.
 *
 * EVERY route below sits behind requireAuth + requireRole("admin"),
 * so a manager or customer receives 403 before any service code runs.
 * Mutating routes validate their body with `validate(...)`; enum
 * whitelists (role/status/paymentStatus) are checked in the service.
 *
 *   GET    /api/admin/overview               - platform statistics
 *   GET    /api/admin/users                  - ?role=&search=&status=
 *   PATCH  /api/admin/users/:id/role         - { role } (not yourself)
 *   PATCH  /api/admin/users/:id/status       - { status } (not yourself)
 *   GET    /api/admin/packages               - ?search=&category=&status=
 *   GET    /api/admin/bookings               - ?status=&search=
 *   GET    /api/admin/transactions           - ?paymentStatus=&search=
 *   POST   /api/admin/categories             - { name, description? }
 *   PATCH  /api/admin/categories/:id         - { name?, description? }
 *   DELETE /api/admin/categories/:id         - 409 while packages use it
 *
 * Package create/edit/delete stays on the existing /api/packages
 * routes (owner/admin) - no duplicate endpoints are added here.
 */
const express = require("express");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { validate } = require("../middleware/validate.middleware");
const {
  getOverview,
  listUsers,
  changeRole,
  changeStatus,
  listPackages,
  listBookings,
  listTransactions,
} = require("../controllers/admin.controller");
const {
  createCategory,
  updateCategory,
  deleteCategory,
} = require("../controllers/category.controller");

const router = express.Router();

// Every admin route is admin-only (customers and managers get 403).
router.use(requireAuth, requireRole("admin"));

router.get("/overview", getOverview);
router.get("/users", listUsers);
router.patch(
  "/users/:id/role",
  validate({ role: { type: "string", required: true, maxLength: 20 } }),
  changeRole
);
router.patch(
  "/users/:id/status",
  validate({ status: { type: "string", required: true, maxLength: 20 } }),
  changeStatus
);
router.get("/packages", listPackages);
router.get("/bookings", listBookings);
router.get("/transactions", listTransactions);

// Category CRUD (the public read lives at GET /api/categories)
router.post(
  "/categories",
  validate({
    name: { type: "string", required: true, minLength: 2, maxLength: 50 },
    description: { type: "string", maxLength: 200 },
  }),
  createCategory
);
router.patch(
  "/categories/:id",
  validate({
    name: { type: "string", minLength: 2, maxLength: 50 },
    description: { type: "string", maxLength: 200 },
  }),
  updateCategory
);
router.delete("/categories/:id", deleteCategory);

module.exports = router;
