/**
 * AI routes - Caterly Assistant (Gemini-backed chat).
 *   POST /api/ai/chat - ask a question, get a grounded reply (JWT required)
 *
 * The Gemini key lives only in the server env; the client just sends
 * the conversation. Validation of each message happens in ai.service.
 */
const express = require("express");
const { requireAuth } = require("../middleware/auth.middleware");
const { validate } = require("../middleware/validate.middleware");
const { chat } = require("../controllers/ai.controller");

const router = express.Router();

router.post(
  "/chat",
  requireAuth,
  validate({
    messages: { type: "array", required: true, minItems: 1 },
  }),
  chat
);

module.exports = router;
