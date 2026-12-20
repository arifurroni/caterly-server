/**
 * Category business logic - public list + admin CRUD.
 *
 * The six categories the website shipped with are seeded automatically
 * the first time the collection is read (or a package validates a
 * category), so existing data keeps working without a manual migration.
 *
 * Rules enforced here:
 *   - slug is derived from the name on CREATE only and never changes
 *     (packages store the slug - renaming must not break them)
 *   - names are unique case-insensitively (create and edit)
 *   - a category in use by >= 1 package cannot be deleted (409)
 *   - package validation asks this service whether a slug exists
 */
const mongoose = require("mongoose");
const Category = require("../models/category.model");
const Package = require("../models/package.model");
const { ApiError } = require("../utils/api-error");

/** The built-in categories (seeded once, then admin-managed). */
const DEFAULT_CATEGORIES = [
  { name: "Wedding", slug: "wedding", description: "Full-service wedding catering" },
  { name: "Corporate", slug: "corporate", description: "Office lunches and corporate events" },
  { name: "Birthday", slug: "birthday", description: "Birthday parties and celebrations" },
  { name: "Boxed Meals", slug: "boxed-meals", description: "Individually boxed meals" },
  { name: "Dessert", slug: "dessert", description: "Desserts and sweet tables" },
  { name: "Cultural", slug: "cultural", description: "Cultural and traditional menus" },
];

/** Escape user input before using it as a $regex search. */
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const slugify = (text) =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/** Insert the defaults once (safe under concurrent requests). */
const ensureDefaults = async () => {
  const count = await Category.countDocuments();
  if (count > 0) return;
  try {
    await Category.insertMany(DEFAULT_CATEGORIES, { ordered: false });
  } catch (error) {
    // another request seeded them first - ignore the duplicate-key error
    if (error.code !== 11000) throw error;
  }
};

/** How many packages use each category (list display + delete guard). */
const countByCategory = async () => {
  const rows = await Package.aggregate([
    { $group: { _id: "$category", count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((r) => [r._id, r.count]));
};

const present = (doc, packageCount = 0) => ({
  id: String(doc._id),
  name: doc.name,
  slug: doc.slug,
  description: doc.description || "",
  packageCount,
  createdAt: doc.createdAt || null,
});

/** GET /api/categories - public list (used by admin + package forms). */
const listCategories = async () => {
  await ensureDefaults();
  const [cats, counts] = await Promise.all([
    Category.find().sort({ name: 1 }).lean(),
    countByCategory(),
  ]);
  return cats.map((c) => present(c, counts.get(c.slug) || 0));
};

/**
 * Validate a category slug for package create/update.
 * Throws 400 when the slug does not match any category.
 * Returns the normalized slug to store on the package.
 */
const assertCategorySlug = async (value) => {
  const slug = String(value ?? "").trim().toLowerCase();
  if (!slug) {
    throw ApiError.badRequest("Validation failed", ['"category" is required']);
  }
  await ensureDefaults();
  const exists = await Category.exists({ slug });
  if (!exists) {
    throw ApiError.badRequest("Validation failed", [
      '"category" must be one of the available categories',
    ]);
  }
  return slug;
};

/** Load one category by id or throw 404 (invalid ids never leak). */
const loadCategory = async (id) => {
  if (!mongoose.isValidObjectId(String(id))) {
    throw ApiError.notFound("Category not found");
  }
  const doc = await Category.findById(id).lean();
  if (!doc) throw ApiError.notFound("Category not found");
  return doc;
};

/** Name uniqueness (case-insensitive), optionally ignoring one id. */
const nameExists = async (name, ignoreId = null) => {
  const filter = { name: new RegExp(`^${escapeRegex(name)}$`, "i") };
  if (ignoreId) filter._id = { $ne: ignoreId };
  return Boolean(await Category.findOne(filter));
};

/** POST /api/admin/categories - create (admin only, route-enforced). */
const createCategory = async (body) => {
  const name = String(body.name).trim();
  const description =
    typeof body.description === "string" ? body.description.trim() : "";

  const slug = slugify(name);
  if (!slug) {
    throw ApiError.badRequest("Validation failed", ['"name" must contain letters or numbers']);
  }
  if (await nameExists(name)) {
    throw ApiError.conflict("A category with this name already exists");
  }

  const created = await Category.create({ name, slug, description });
  return present(created.toObject(), 0);
};

/** PATCH /api/admin/categories/:id - edit name/description (slug stays). */
const updateCategory = async (id, body) => {
  const doc = await loadCategory(id);
  const set = {};

  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (await nameExists(name, doc._id)) {
      throw ApiError.conflict("A category with this name already exists");
    }
    set.name = name; // slug deliberately NOT touched
  }
  if (body.description !== undefined) {
    set.description = String(body.description).trim();
  }

  if (Object.keys(set).length === 0) {
    throw ApiError.badRequest("No updatable fields in request body");
  }

  const updated = await Category.findByIdAndUpdate(
    doc._id,
    { $set: set },
    { new: true, runValidators: true }
  ).lean();
  const counts = await countByCategory();
  return present(updated, counts.get(updated.slug) || 0);
};

/** DELETE /api/admin/categories/:id - blocked while packages use it. */
const deleteCategory = async (id) => {
  const doc = await loadCategory(id);
  const packageCount = await Package.countDocuments({ category: doc.slug });
  if (packageCount > 0) {
    throw ApiError.conflict(
      `Cannot delete this category: ${packageCount} package${
        packageCount === 1 ? "" : "s"
      } still use it`
    );
  }
  await Category.findByIdAndDelete(doc._id);
  return { id: String(doc._id), name: doc.name };
};

module.exports = {
  listCategories,
  assertCategorySlug,
  createCategory,
  updateCategory,
  deleteCategory,
};
