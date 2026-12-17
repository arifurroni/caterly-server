/**
 * Package controller - thin HTTP layer over the package service.
 */
const { sendSuccess } = require("../utils/api-response");
const packageService = require("../services/package.service");

/** GET /api/packages?featured=true&category=wedding&search=box */
const listPackages = async (req, res, next) => {
  try {
    const packages = await packageService.listPackages(req.query);
    return sendSuccess(res, packages, "Packages loaded");
  } catch (error) {
    return next(error);
  }
};

/** GET /api/packages/:slug */
const getPackage = async (req, res, next) => {
  try {
    const pkg = await packageService.getPackageBySlug(req.params.slug);
    return sendSuccess(res, pkg, "Package loaded");
  } catch (error) {
    return next(error);
  }
};

module.exports = { listPackages, getPackage };
