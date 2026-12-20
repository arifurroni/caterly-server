/**
 * Authentication & authorization middleware.
 *
 * How it works (no secrets shared between servers):
 *   1. BetterAuth (Next.js, port 3000) signs JWTs with a private key
 *      stored in MongoDB and exposes the PUBLIC key at
 *      GET http://localhost:3000/api/auth/jwks
 *   2. We fetch that JWKS here and verify the token's signature,
 *      issuer and audience with the `jose` library.
 *   3. The verified payload IS the BetterAuth user object (plus `sub`
 *      = user id), so `req.user` is trustworthy.
 *
 * Security rules this file follows:
 *   - We only trust values that come out of a VERIFIED token.
 *   - We never read user id / role from the request body or query.
 *   - The token was issued by BetterAuth where `role` has `input: false`,
 *     so a user could not have set their own role at sign-up.
 *
 * Usage:
 *   const { requireAuth, requireRole } = require("../middleware/auth.middleware");
 *   router.get("/me", requireAuth, controller.getMe);
 *   router.get("/admin", requireAuth, requireRole("admin", "manager"), controller.admin);
 */
const { createRemoteJWKSet, jwtVerify } = require("jose");
const mongoose = require("mongoose");
const { ApiError } = require("../utils/api-error");

// The Next.js app that hosts BetterAuth (from .env)
const AUTH_BASE_URL = process.env.AUTH_BASE_URL || "http://localhost:3000";
const JWKS_URL = `${AUTH_BASE_URL}/api/auth/jwks`;

// BetterAuth signs issuer & audience = its baseURL, so we check the same
const EXPECTED_ISSUER = AUTH_BASE_URL;
const EXPECTED_AUDIENCE = AUTH_BASE_URL;

// Remote JWKS client - fetches & caches the public keys automatically,
// and re-fetches when it sees an unknown key id (key rotation).
let jwks = null;
const getJwks = () => {
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(JWKS_URL));
  }
  return jwks;
};

/**
 * Verifies a BetterAuth JWT and returns its payload.
 * Throws ApiError.unauthorized() when the token is missing/invalid/expired.
 */
const verifyAuthToken = async (token) => {
  try {
    const { payload } = await jwtVerify(token, getJwks(), {
      issuer: EXPECTED_ISSUER,
      audience: EXPECTED_AUDIENCE,
    });
    if (!payload.sub) {
      throw ApiError.unauthorized("Token is missing a subject (user id)");
    }
    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    // jose throws for: bad signature, expired, wrong issuer/audience, unknown key...
    // We never tell the client which part failed.
    throw ApiError.unauthorized("Invalid or expired token");
  }
};

/**
 * requireAuth - rejects any request without a valid Bearer token.
 * On success it attaches the VERIFIED user to req.user:
 *   req.user = { id, name, email, role, status, ... }
 *
 * Role and status are re-read from the database on EVERY request:
 *   - a role change by an admin is effective immediately (the JWT
 *     itself is long-lived, so trusting its role would not be)
 *   - a deactivated account (status "inactive") gets 403 at once
 *   - a deleted account gets 401
 */
const requireAuth = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");

    if (scheme !== "Bearer" || !token) {
      throw ApiError.unauthorized("Missing or invalid Authorization header");
    }

    const payload = await verifyAuthToken(token);

    // Build the user object ONLY from the verified token - never from
    // req.body / req.query, so the client cannot spoof anything.
    const { sub, ...rest } = payload;
    const user = { id: sub, ...rest };

    // Fresh authorization data from the source of truth (`user`).
    if (!mongoose.isValidObjectId(String(sub))) {
      throw ApiError.unauthorized("Invalid token subject");
    }
    const doc = await mongoose.connection
      .collection("user")
      .findOne(
        { _id: new mongoose.Types.ObjectId(String(sub)) },
        { projection: { role: 1, status: 1 } }
      );
    if (!doc) {
      throw ApiError.unauthorized("Account no longer exists");
    }
    user.role = doc.role || user.role || "customer";
    user.status = doc.status === "inactive" ? "inactive" : "active";
    if (user.status === "inactive") {
      throw ApiError.forbidden("This account has been deactivated");
    }

    req.user = user;

    return next();
  } catch (error) {
    return next(error);
  }
};

/**
 * requireRole - role check. Must run AFTER requireAuth.
 *
 *   router.get("/admin", requireAuth, requireRole("admin", "manager"), handler)
 *
 * Accepts one role or several: requireRole("admin"), requireRole("admin", "manager")
 */
const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      // Should not happen if requireAuth ran first, but never assume.
      return next(ApiError.unauthorized());
    }

    if (!roles.includes(req.user.role)) {
      return next(
        ApiError.forbidden(`This action requires one of these roles: ${roles.join(", ")}`)
      );
    }

    return next();
  };
};

/**
 * Ownership check - prevents users from touching each other's resources.
 *
 * In a controller:
 *   assertOwnership(req.user.id, booking.userId); // throws 403 if it's not yours
 *
 * Managers/Admins are allowed too (pass their role in).
 */
const assertOwnership = (currentUserId, resourceOwnerId, currentUserRole = null) => {
  const isOwner = String(currentUserId) === String(resourceOwnerId);
  const isStaff = currentUserRole === "admin" || currentUserRole === "manager";

  if (!isOwner && !isStaff) {
    throw ApiError.forbidden("You are not allowed to access this resource");
  }
};

module.exports = { requireAuth, requireRole, verifyAuthToken, assertOwnership };
