/**
 * Package business logic - public website queries + package management API.
 *
 * Everything that touches MongoDB lives here (search, filtering,
 * sorting, pagination all use MongoDB queries, not in-memory work).
 * Controllers stay a thin HTTP layer on top of these functions.
 *
 * API input uses `minimumGuests` (per spec); the stored field is the
 * website's `minGuests` - one source of truth, mapped in/out here.
 */
const mongoose = require("mongoose");
const Package = require("../models/package.model");
const { ApiError } = require("../utils/api-error");
const { assertCategorySlug } = require("./category.service");

const MAX_PAGE_SIZE = 100;

// Escape user input before using it as a $regex search
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** API shape: expose minimumGuests alongside the stored minGuests. */
const present = (doc) => (doc ? { ...doc, minimumGuests: doc.minGuests } : doc);

/** Validate + normalize embedded menu items (no separate menu collection). */
const validateMenuItems = (items) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw ApiError.badRequest("Validation failed", ['"menuItems" must have at least 1 item']);
  }

  const errors = [];
  const normalized = items.map((item, i) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`menuItems[${i}] must be an object`);
      return null;
    }

    const name = typeof item.name === "string" ? item.name.trim() : "";
    const description =
      typeof item.description === "string" ? item.description.trim() : "";
    const category = typeof item.category === "string" ? item.category.trim() : "";
    const image = typeof item.image === "string" ? item.image.trim() : "";

    if (name.length < 2 || name.length > 100) {
      errors.push(`menuItems[${i}].name must be between 2 and 100 characters`);
    }
    if (description.length < 5 || description.length > 1000) {
      errors.push(`menuItems[${i}].description must be between 5 and 1000 characters`);
    }
    if (category.length < 2 || category.length > 50) {
      errors.push(`menuItems[${i}].category must be between 2 and 50 characters`);
    }
    if (item.image !== undefined && item.image !== null && typeof item.image !== "string") {
      errors.push(`menuItems[${i}].image must be a string`);
    }

    return { name, description, category, image }; // image "" = optional, omitted
  });

  if (errors.length > 0) {
    throw ApiError.badRequest("Invalid menu items", errors);
  }

  return normalized;
};

/**
 * Validate a category slug against the admin-managed category list
 * (category.service owns the source of truth; it also seeds the
 * built-in categories on first use).
 */
const assertCategory = (category) => assertCategorySlug(category);

/** URL-friendly id from a package name, e.g. "Royal Feast" -> "royal-feast" */
const slugify = (text) =>
  String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "package";

/** Append -2, -3, ... until the slug is free (bounded, then random). */
const ensureUniqueSlug = async (base) => {
  for (let n = 1; n <= 100; n += 1) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    const exists = await Package.exists({ slug: candidate });
    if (!exists) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
};

/**
 * Build the MongoDB filter for list queries.
 *   - public lists only see published packages (a missing isPublished
 *     field counts as published so the seeded website data still shows)
 *   - category + price range + name/tagline/description search
 *   - managerId restricts the list to one manager's packages
 */
const buildFilter = ({
  featured,
  category,
  search,
  minPrice,
  maxPrice,
  managerId,
  includeUnpublished = false,
} = {}) => {
  const filter = {};

  if (!includeUnpublished) {
    filter.isPublished = { $ne: false }; // drafts stay hidden from the public
  }

  if (managerId) {
    filter.managerId = managerId; // mongoose casts a hex string to ObjectId
  }

  if (featured === "true") filter.featured = true;
  if (featured === "false") filter.featured = false;

  if (category) {
    filter.category = String(category).toLowerCase();
  }

  const min = Number(minPrice);
  const max = Number(maxPrice);
  if (minPrice !== undefined && minPrice !== "" && Number.isFinite(min)) {
    filter.pricePerPerson = { ...(filter.pricePerPerson || {}), $gte: min };
  }
  if (maxPrice !== undefined && maxPrice !== "" && Number.isFinite(max)) {
    filter.pricePerPerson = { ...(filter.pricePerPerson || {}), $lte: max };
  }

  if (search && String(search).trim()) {
    const regex = new RegExp(escapeRegex(String(search).trim()), "i");
    filter.$or = [{ name: regex }, { tagline: regex }, { description: regex }];
  }

  return filter;
};

/** sort=price_asc | price_desc; default keeps the website's ordering. */
const buildSort = (sort) => {
  if (sort === "price_asc") return { pricePerPerson: 1, name: 1 };
  if (sort === "price_desc") return { pricePerPerson: -1, name: 1 };
  return { featured: -1, rating: -1, name: 1 };
};

/** Pagination is opt-in: only applied when page and/or limit is sent. */
const parsePagination = ({ page, limit } = {}) => {
  if (page === undefined && limit === undefined) return null;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(limit, 10) || 10));
  return { page: pageNum, limit: limitNum, skip: (pageNum - 1) * limitNum };
};

/** Shared list runner: MongoDB find + sort (+ skip/limit + count). */
const runList = async (filter, sortSpec, pagination) => {
  if (!pagination) {
    const items = await Package.find(filter).sort(sortSpec).lean();
    return { packages: items.map(present) };
  }

  const [items, total] = await Promise.all([
    Package.find(filter).sort(sortSpec).skip(pagination.skip).limit(pagination.limit).lean(),
    Package.countDocuments(filter),
  ]);

  return {
    packages: items.map(present),
    meta: {
      total,
      page: pagination.page,
      limit: pagination.limit,
      totalPages: Math.max(1, Math.ceil(total / pagination.limit)),
    },
  };
};

/**
 * Public list - published packages only.
 *   ?featured=true&category=wedding&search=box&minPrice=40&maxPrice=90
 *   &sort=price_asc|price_desc&page=1&limit=12
 * Returns { packages, meta? } (meta only when page/limit was requested).
 */
const listPackages = async (query = {}) => {
  const filter = buildFilter(query);
  const sortSpec = buildSort(query.sort);
  const pagination = parsePagination(query);
  return runList(filter, sortSpec, pagination);
};

/**
 * Manager's own packages - includes drafts (isPublished: false).
 * Same search/filter/sort/pagination options as the public list.
 */
const listPackagesByManager = async (managerId, query = {}) => {
  const filter = buildFilter({ ...query, managerId, includeUnpublished: true });
  const sortSpec = buildSort(query.sort);
  const pagination = parsePagination(query);
  return runList(filter, sortSpec, pagination);
};

/**
 * Manager display info for the package details page.
 * Looks up the authenticated user's name (no email is exposed publicly).
 * Returns null when the package has no owner (seeded website data).
 */
const loadManagerInfo = async (managerId) => {
  if (!managerId) return null;
  try {
    const doc = await mongoose.connection
      .collection("user")
      .findOne(
        { _id: new mongoose.Types.ObjectId(String(managerId)) },
        { projection: { name: 1 } }
      );
    return doc && doc.name ? { name: doc.name } : null;
  } catch {
    return null; // never fail the page because of a lookup issue
  }
};

/**
 * Get one package by MongoDB _id OR by slug (the public website
 * still links by slug, so both resolve on the same endpoint).
 * Throws 404 when neither matches. Attaches `manager.name` for display.
 */
const getPackageByIdOrSlug = async (idOrSlug) => {
  const value = String(idOrSlug);
  let pkg = null;

  if (mongoose.isValidObjectId(value)) {
    pkg = await Package.findById(value).lean();
  }

  if (!pkg) {
    pkg = await Package.findOne({ slug: value.toLowerCase() }).lean();
  }

  if (!pkg) {
    throw ApiError.notFound("Package not found");
  }

  const result = present(pkg);
  result.manager = await loadManagerInfo(pkg.managerId);
  return result;
};

/**
 * Create a package. `managerId` comes from the VERIFIED JWT
 * (never from the request body). Website-only fields fall back to
 * schema defaults (tagline "", menu [], etc.).
 */
const createPackage = async (managerId, body) => {
  const category = await assertCategory(body.category);
  const menuItems = validateMenuItems(body.menuItems);
  const slug = await ensureUniqueSlug(slugify(body.name));

  const created = await Package.create({
    slug,
    name: String(body.name).trim(),
    description: String(body.description).trim(),
    category,
    image: String(body.image).trim(),
    pricePerPerson: body.pricePerPerson,
    minGuests: Math.round(body.minimumGuests), // spec field -> stored field
    menuItems,
    additionalInformation:
      typeof body.additionalInformation === "string"
        ? body.additionalInformation.trim()
        : "",
    isPublished: typeof body.isPublished === "boolean" ? body.isPublished : true,
    managerId, // owner comes from the token
  });

  return present(created.toObject());
};

/**
 * Partial update of an allowed field subset (whitelist below).
 * `managerId` and `slug` are deliberately NOT updatable - a manager
 * cannot transfer ownership or rewrite URLs through the body.
 */
const updatePackage = async (idOrSlug, body) => {
  const pkg = await getPackageByIdOrSlug(idOrSlug); // throws 404

  const set = {};

  if (body.name !== undefined) set.name = String(body.name).trim();
  if (body.description !== undefined) set.description = String(body.description).trim();
  if (body.category !== undefined) set.category = await assertCategory(body.category);
  if (body.image !== undefined) set.image = String(body.image).trim();
  if (body.pricePerPerson !== undefined) set.pricePerPerson = body.pricePerPerson;
  if (body.minimumGuests !== undefined) set.minGuests = Math.round(body.minimumGuests);
  if (body.menuItems !== undefined) set.menuItems = validateMenuItems(body.menuItems);
  if (body.additionalInformation !== undefined) {
    set.additionalInformation = String(body.additionalInformation).trim();
  }
  if (body.isPublished !== undefined) set.isPublished = body.isPublished;

  if (Object.keys(set).length === 0) {
    throw ApiError.badRequest("No updatable fields in request body");
  }

  const updated = await Package.findByIdAndUpdate(
    pkg._id,
    { $set: set },
    { new: true, runValidators: true }
  ).lean();

  return present(updated);
};

/** Delete a package (ownership is enforced in the controller). */
const deletePackage = async (idOrSlug) => {
  const pkg = await getPackageByIdOrSlug(idOrSlug); // throws 404
  await Package.findByIdAndDelete(pkg._id);
  return pkg;
};

module.exports = {
  listPackages,
  listPackagesByManager,
  getPackageByIdOrSlug,
  createPackage,
  updatePackage,
  deletePackage,
  buildFilter, // reused by admin.service for the admin package list
};
