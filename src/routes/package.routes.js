/**
 * Public package routes.
 *   GET /api/packages          - list (?featured=true, ?category=, ?search=)
 *   GET /api/packages/:slug    - one package
 */
const express = require("express");
const { listPackages, getPackage } = require("../controllers/package.controller");

const router = express.Router();

router.get("/", listPackages);
router.get("/:slug", getPackage);

module.exports = router;
