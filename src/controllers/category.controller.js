/**
 * Category controller - thin HTTP layer over category.service.
 *
 * GET is public (the website and package forms read categories);
 * create/update/delete are only ever reached through admin routes
 * guarded by requireRole("admin") - see admin.routes.js.
 */
const { sendSuccess } = require("../utils/api-response");
const categoryService = require("../services/category.service");

/** GET /api/categories - public list with per-category package counts. */
const listCategories = async (req, res, next) => {
  try {
    const categories = await categoryService.listCategories();
    return sendSuccess(res, categories, "Categories loaded");
  } catch (error) {
    return next(error);
  }
};

/** POST /api/admin/categories - create a category. */
const createCategory = async (req, res, next) => {
  try {
    const category = await categoryService.createCategory(req.body);
    return sendSuccess(res, category, "Category created", 201);
  } catch (error) {
    return next(error);
  }
};

/** PATCH /api/admin/categories/:id - edit name/description. */
const updateCategory = async (req, res, next) => {
  try {
    const category = await categoryService.updateCategory(req.params.id, req.body);
    return sendSuccess(res, category, "Category updated");
  } catch (error) {
    return next(error);
  }
};

/** DELETE /api/admin/categories/:id - blocked while in use (409). */
const deleteCategory = async (req, res, next) => {
  try {
    const result = await categoryService.deleteCategory(req.params.id);
    return sendSuccess(res, result, "Category deleted");
  } catch (error) {
    return next(error);
  }
};

module.exports = { listCategories, createCategory, updateCategory, deleteCategory };
