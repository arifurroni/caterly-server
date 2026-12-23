/**
 * Category routes - public read.
 *
 *   GET /api/categories  - every category with its package count
 *
 * Used by the admin dashboard AND the package create/edit forms to
 * offer the current category list (seeded with the built-in six on
 * first use). Mutations live under /api/admin/categories.
 */
import express from "express";
import { listCategories } from "../controllers/category.controller.js";

const router = express.Router();

router.get("/", listCategories);

export default router;
