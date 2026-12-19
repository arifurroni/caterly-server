/**
 * User profile business logic - reads and updates the logged-in
 * user's document in the `user` collection (BetterAuth's storage).
 *
 * Only WHITELISTED business fields are ever written here; `email`,
 * `role` and `emailVerified` are deliberately absent so a profile
 * update can never escalate privileges or change the login address.
 * The display name is managed by BetterAuth itself (authClient.updateUser).
 */
const mongoose = require("mongoose");
const { ApiError } = require("../utils/api-error");

const BUSINESS_FIELDS = ["businessName", "businessPhone", "businessAddress", "businessDescription"];

const PROJECTION = {
  name: 1,
  email: 1,
  role: 1,
  createdAt: 1,
  businessName: 1,
  businessPhone: 1,
  businessAddress: 1,
  businessDescription: 1,
};

/** Load the caller's user document (never someone else's). */
const loadUser = async (userId) => {
  if (!mongoose.isValidObjectId(String(userId))) {
    throw ApiError.notFound("User not found");
  }
  const doc = await mongoose.connection
    .collection("user")
    .findOne(
      { _id: new mongoose.Types.ObjectId(String(userId)) },
      { projection: PROJECTION }
    );
  if (!doc) {
    throw ApiError.notFound("User not found");
  }
  return {
    id: String(doc._id),
    name: doc.name || "",
    email: doc.email || "",
    role: doc.role || "customer",
    createdAt: doc.createdAt || null,
    businessName: doc.businessName || "",
    businessPhone: doc.businessPhone || "",
    businessAddress: doc.businessAddress || "",
    businessDescription: doc.businessDescription || "",
  };
};

/** GET /api/auth/profile - full profile incl. business fields. */
const getProfile = async (userId) => loadUser(userId);

/**
 * PATCH /api/auth/profile - partial update of the business fields.
 * Unknown keys are ignored; empty strings clear a field.
 */
const updateProfile = async (userId, body = {}) => {
  const set = {};
  for (const field of BUSINESS_FIELDS) {
    if (body[field] !== undefined) {
      if (typeof body[field] !== "string") {
        throw ApiError.badRequest("Validation failed", [`"${field}" must be a string`]);
      }
      set[field] = body[field].trim();
    }
  }

  if (Object.keys(set).length === 0) {
    throw ApiError.badRequest("No updatable fields in request body");
  }

  if (!mongoose.isValidObjectId(String(userId))) {
    throw ApiError.notFound("User not found");
  }

  const result = await mongoose.connection.collection("user").updateOne(
    { _id: new mongoose.Types.ObjectId(String(userId)) },
    { $set: set }
  );

  if (result.matchedCount === 0) {
    throw ApiError.notFound("User not found");
  }

  return loadUser(userId);
};

module.exports = { getProfile, updateProfile, BUSINESS_FIELDS };
