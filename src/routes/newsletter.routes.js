/**
 * Newsletter routes.
 *   POST /api/newsletter - subscribe (validated)
 */
const express = require("express");
const { validate } = require("../middleware/validate.middleware");
const { subscribe } = require("../controllers/newsletter.controller");

const router = express.Router();

router.post(
  "/",
  validate({
    email: { type: "email", required: true },
  }),
  subscribe
);

module.exports = router;
