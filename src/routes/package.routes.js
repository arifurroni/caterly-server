/**
 * Package routes - public reads + manager-only management.
 *
 *   GET    /api/packages                   - published packages
 *     query: featured, category, search, minPrice, maxPrice,
 *            sort=price_asc|price_desc, page, limit
 *   POST   /api/packages                   - create (manager/admin)
 *   GET    /api/packages/manager/:managerId - a manager's packages incl. drafts
 *     (manager/admin; managers only for their own id)
 *   GET    /api/packages/:idOrSlug         - one package by _id or slug (public)
 *   PUT    /api/packages/:idOrSlug         - update (owner/admin)
 *   DELETE /api/packages/:idOrSlug         - delete (owner/admin)
 *
 * Route order matters: the specific /manager/:managerId route is
 * registered before the /:idOrSlug catch-all.
 */
const express = require("express");
const { validate } = require("../middleware/validate.middleware");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const {
  listPackages,
  getPackage,
  listPackagesByManager,
  createPackage,
  updatePackage,
  deletePackage,
} = require("../controllers/package.controller");

const router = express.Router();

// Flat-field rules for the create body. Nested menuItems are validated
// in the service (validate() only handles flat fields).
const createSchema = {
  name: { type: "string", required: true, minLength: 2, maxLength: 100 },
  description: { type: "string", required: true, minLength: 10, maxLength: 2000 },
  category: { type: "string", required: true }, // enum checked in the service
  image: { type: "string", required: true, maxLength: 300 },
  pricePerPerson: { type: "number", required: true, min: 0 },
  minimumGuests: { type: "number", required: true, min: 1 },
  menuItems: { type: "array", required: true, minItems: 1 },
  additionalInformation: { type: "string", maxLength: 2000 },
  isPublished: { type: "boolean" },
  // managerId is ignored on purpose - ownership comes from the JWT
};

// Partial update: same rules without `required`, so only the fields
// actually sent are validated.
const updateSchema = {
  name: { type: "string", minLength: 2, maxLength: 100 },
  description: { type: "string", minLength: 10, maxLength: 2000 },
  category: { type: "string" },
  image: { type: "string", maxLength: 300 },
  pricePerPerson: { type: "number", min: 0 },
  minimumGuests: { type: "number", min: 1 },
  menuItems: { type: "array", minItems: 1 },
  additionalInformation: { type: "string", maxLength: 2000 },
  isPublished: { type: "boolean" },
};

// --- public reads ---
router.get("/", listPackages);
router.get("/manager/:managerId", requireAuth, requireRole("admin", "manager"), listPackagesByManager);
router.get("/:idOrSlug", getPackage);

// --- manager-only mutations (ownership checked in the controller) ---
router.post(
  "/",
  requireAuth,
  requireRole("admin", "manager"),
  validate(createSchema),
  createPackage
);
router.put(
  "/:idOrSlug",
  requireAuth,
  requireRole("admin", "manager"),
  validate(updateSchema),
  updatePackage
);
router.delete(
  "/:idOrSlug",
  requireAuth,
  requireRole("admin", "manager"),
  deletePackage
);

module.exports = router;
