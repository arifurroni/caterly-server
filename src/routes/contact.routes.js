/**
 * Contact routes.
 *   POST /api/contact - send a message (validated)
 */
const express = require("express");
const { validate } = require("../middleware/validate.middleware");
const { createMessage } = require("../controllers/contact.controller");

const router = express.Router();

router.post(
  "/",
  validate({
    name: { type: "string", required: true, minLength: 2, maxLength: 100 },
    email: { type: "email", required: true },
    phone: { type: "string", maxLength: 30 },
    subject: { type: "string", maxLength: 200 },
    message: { type: "string", required: true, minLength: 10, maxLength: 3000 },
  }),
  createMessage
);

module.exports = router;
