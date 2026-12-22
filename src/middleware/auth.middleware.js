
/**
 * Authentication & authorization middleware.
 */

const mongoose = require("mongoose");
const { ApiError } = require("../utils/api-error");

// BetterAuth configuration
const AUTH_BASE_URL =
  process.env.AUTH_BASE_URL || "http://localhost:3000";

const JWKS_URL = `${AUTH_BASE_URL}/api/auth/jwks`;

const EXPECTED_ISSUER = AUTH_BASE_URL;
const EXPECTED_AUDIENCE = AUTH_BASE_URL;

// Dynamically import jose (ESM compatibility with CommonJS)
let josePromise = null;

const getJose = () => {
  if (!josePromise) {
    josePromise = import("jose");
  }
  return josePromise;
};

// Remote JWKS client
let jwks = null;

const getJwks = async () => {
  if (!jwks) {
    const { createRemoteJWKSet } = await getJose();
    jwks = createRemoteJWKSet(new URL(JWKS_URL));
  }

  return jwks;
};

/**
 * Verifies a BetterAuth JWT.
 */
const verifyAuthToken = async (token) => {
  try {
    const { jwtVerify } = await getJose();

    const { payload } = await jwtVerify(
      token,
      await getJwks(),
      {
        issuer: EXPECTED_ISSUER,
        audience: EXPECTED_AUDIENCE,
      }
    );

    if (!payload.sub) {
      throw ApiError.unauthorized(
        "Token is missing a subject (user id)"
      );
    }

    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;

    throw ApiError.unauthorized("Invalid or expired token");
  }
};

/**
 * Authentication middleware.
 */
const requireAuth = async (req, res, next) => {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");

    if (scheme !== "Bearer" || !token) {
      throw ApiError.unauthorized(
        "Missing or invalid Authorization header"
      );
    }

    const payload = await verifyAuthToken(token);

    const { sub, ...rest } = payload;
    const user = { id: sub, ...rest };

    if (!mongoose.isValidObjectId(String(sub))) {
      throw ApiError.unauthorized("Invalid token subject");
    }

    const doc = await mongoose.connection
      .collection("user")
      .findOne(
        {
          _id: new mongoose.Types.ObjectId(String(sub)),
        },
        {
          projection: {
            role: 1,
            status: 1,
          },
        }
      );

    if (!doc) {
      throw ApiError.unauthorized("Account no longer exists");
    }

    user.role = doc.role || user.role || "customer";
    user.status =
      doc.status === "inactive" ? "inactive" : "active";

    if (user.status === "inactive") {
      throw ApiError.forbidden(
        "This account has been deactivated"
      );
    }

    req.user = user;

    return next();
  } catch (error) {
    return next(error);
  }
};

/**
 * Role authorization middleware.
 */
const requireRole = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(ApiError.unauthorized());
    }

    if (!roles.includes(req.user.role)) {
      return next(
        ApiError.forbidden(
          `This action requires one of these roles: ${roles.join(", ")}`
        )
      );
    }

    return next();
  };
};

/**
 * Ownership check.
 */
const assertOwnership = (
  currentUserId,
  resourceOwnerId,
  currentUserRole = null
) => {
  const isOwner =
    String(currentUserId) === String(resourceOwnerId);

  const isStaff =
    currentUserRole === "admin" ||
    currentUserRole === "manager";

  if (!isOwner && !isStaff) {
    throw ApiError.forbidden(
      "You are not allowed to access this resource"
    );
  }
};

module.exports = {
  requireAuth,
  requireRole,
  verifyAuthToken,
  assertOwnership,
};
