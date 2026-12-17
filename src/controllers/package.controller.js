/**
 * Package controller - thin HTTP layer over the package service.
 *
 * Public:  GET /api/packages, GET /api/packages/:idOrSlug
 * Manager: POST /api/packages, PUT /api/packages/:idOrSlug,
 *          DELETE /api/packages/:idOrSlug, GET /api/packages/manager/:managerId
 *
 * Authorization rules enforced here:
 *   - managerId always comes from the verified token (req.user.id)
 *   - managers can only modify/list their own packages (admins may
 *     touch any package)
 */
const mongoose = require("mongoose");
const { sendSuccess } = require("../utils/api-response");
const { ApiError } = require("../utils/api-error");
const packageService = require("../services/package.service");

/** GET /api/packages?featured=true&category=wedding&search=box&minPrice=40&sort=price_asc&page=1&limit=12 */
const listPackages = async (req, res, next) => {
  try {
    const { packages, meta } = await packageService.listPackages(req.query);
    return sendSuccess(res, packages, "Packages loaded", 200, meta);
  } catch (error) {
    return next(error);
  }
};

/** GET /api/packages/:idOrSlug - by MongoDB _id or by slug */
const getPackage = async (req, res, next) => {
  try {
    const pkg = await packageService.getPackageByIdOrSlug(req.params.idOrSlug);
    return sendSuccess(res, pkg, "Package loaded");
  } catch (error) {
    return next(error);
  }
};

/** GET /api/packages/manager/:managerId - a manager's packages (incl. drafts) */
const listPackagesByManager = async (req, res, next) => {
  try {
    const { managerId } = req.params;

    if (!mongoose.isValidObjectId(managerId)) {
      throw ApiError.badRequest("Invalid manager id");
    }

    // Self-or-admin: managers may only list their own packages
    if (req.user.role !== "admin" && String(req.user.id) !== managerId) {
      throw ApiError.forbidden("You can only view your own packages");
    }

    const { packages, meta } = await packageService.listPackagesByManager(
      managerId,
      req.query
    );
    return sendSuccess(res, packages, "Packages loaded", 200, meta);
  } catch (error) {
    return next(error);
  }
}

/** POST /api/packages - create; owner = verified token user */
const createPackage = async (req, res, next) => {
  try {
    const pkg = await packageService.createPackage(req.user.id, req.body);
    return sendSuccess(res, pkg, "Package created", 201);
  } catch (error) {
    return next(error);
  }
};

/** PUT /api/packages/:idOrSlug - update (own package or admin) */
const updatePackage = async (req, res, next) => {
  try {
    const pkg = await packageService.getPackageByIdOrSlug(req.params.idOrSlug);

    const isOwner = pkg.managerId && String(pkg.managerId) === req.user.id;
    if (!isOwner && req.user.role !== "admin") {
      throw ApiError.forbidden("You can only modify your own packages");
    }

    const updated = await packageService.updatePackage(pkg._id, req.body);
    return sendSuccess(res, updated, "Package updated");
  } catch (error) {
    return next(error);
  }
};

/** DELETE /api/packages/:idOrSlug - delete (own package or admin) */
const deletePackage = async (req, res, next) => {
  try {
    const pkg = await packageService.getPackageByIdOrSlug(req.params.idOrSlug);

    const isOwner = pkg.managerId && String(pkg.managerId) === req.user.id;
    if (!isOwner && req.user.role !== "admin") {
      throw ApiError.forbidden("You can only modify your own packages");
    }

    await packageService.deletePackage(pkg._id);
    return sendSuccess(res, null, "Package deleted");
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  listPackages,
  getPackage,
  listPackagesByManager,
  createPackage,
  updatePackage,
  deletePackage,
};
