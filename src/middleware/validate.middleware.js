/**
 * Basic request body validation - no extra dependencies needed.
 *
 * Create a schema describing the fields you expect, then attach the
 * middleware to any route that receives a body:
 *
 *   const { validate } = require("../middleware/validate.middleware");
 *
 *   router.post(
 *     "/",
 *     validate({
 *       name:  { type: "string",  required: true, minLength: 2 },
 *       email: { type: "email",   required: true },
 *       age:   { type: "number",  min: 18, max: 120 },
 *       tags:  { type: "array",   minItems: 1 },
 *       active:{ type: "boolean" },
 *     }),
 *     controller.create
 *   );
 *
 * If anything is invalid it calls next() with a 400 ApiError containing
 * an `errors` array of messages - the error handler sends them to the client.
 */
const { ApiError } = require("../utils/api-error");

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const validate = (schema) => {
  return (req, res, next) => {
    const errors = [];
    const body = req.body || {};

    for (const [field, rules] of Object.entries(schema)) {
      const value = body[field];
      const isEmpty = value === undefined || value === null || value === "";

      // Required but missing
      if (rules.required && isEmpty) {
        errors.push(`"${field}" is required`);
        continue;
      }

      // Optional and not provided - nothing else to check
      if (isEmpty) continue;

      switch (rules.type) {
        case "string": {
          if (typeof value !== "string") {
            errors.push(`"${field}" must be a string`);
            break;
          }
          const length = value.trim().length;
          if (rules.minLength && length < rules.minLength) {
            errors.push(`"${field}" must be at least ${rules.minLength} characters`);
          }
          if (rules.maxLength && length > rules.maxLength) {
            errors.push(`"${field}" must be at most ${rules.maxLength} characters`);
          }
          break;
        }

        case "number": {
          if (typeof value !== "number" || Number.isNaN(value)) {
            errors.push(`"${field}" must be a number`);
            break;
          }
          if (rules.min !== undefined && value < rules.min) {
            errors.push(`"${field}" must be at least ${rules.min}`);
          }
          if (rules.max !== undefined && value > rules.max) {
            errors.push(`"${field}" must be at most ${rules.max}`);
          }
          break;
        }

        case "boolean": {
          if (typeof value !== "boolean") {
            errors.push(`"${field}" must be true or false`);
          }
          break;
        }

        case "email": {
          if (typeof value !== "string" || !EMAIL_REGEX.test(value)) {
            errors.push(`"${field}" must be a valid email address`);
          }
          break;
        }

        case "array": {
          if (!Array.isArray(value)) {
            errors.push(`"${field}" must be an array`);
            break;
          }
          if (rules.minItems && value.length < rules.minItems) {
            errors.push(`"${field}" must have at least ${rules.minItems} items`);
          }
          break;
        }

        case "object": {
          if (typeof value !== "object" || value === null || Array.isArray(value)) {
            errors.push(`"${field}" must be an object`);
          }
          break;
        }

        default:
          // Unknown type - we don't block the request, just skip the check
          break;
      }
    }

    if (errors.length > 0) {
      return next(ApiError.badRequest("Validation failed", errors));
    }

    return next();
  };
};

module.exports = { validate };
