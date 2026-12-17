/**
 * Package service - business logic for the public packages API.
 */
const Package = require("../models/package.model");
const { ApiError } = require("../utils/api-error");

// Escape user input before using it in a $regex search
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * List packages with optional filters:
 *   featured=true  -> only featured packages (homepage)
 *   category=wedding
 *   search=wedding
 */
const listPackages = async ({ featured, category, search, limit } = {}) => {
  const filter = {};

  if (featured === "true") filter.featured = true;
  if (featured === "false") filter.featured = false;

  if (category) {
    filter.category = category.toLowerCase();
  }

  if (search && search.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), "i");
    filter.$or = [{ name: regex }, { tagline: regex }, { description: regex }];
  }

  const query = Package.find(filter).sort({ featured: -1, rating: -1, name: 1 });

  if (limit) {
    query.limit(Number(limit));
  }

  return query.lean();
};

/** Get a single package by its slug (URL-friendly id). */
const getPackageBySlug = async (slug) => {
  const pkg = await Package.findOne({ slug: slug.toLowerCase() }).lean();
  if (!pkg) {
    throw ApiError.notFound("Package not found");
  }
  return pkg;
};

module.exports = { listPackages, getPackageBySlug };
