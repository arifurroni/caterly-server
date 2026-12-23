/**
 * AI routes - Caterly Assistant (Gemini-backed chat).
 *   POST /api/ai/chat - ask a question, get a grounded reply (JWT required)
 *
 * The Gemini key lives only in the server env; the client just sends
 * the conversation. Validation of each message happens in ai.service.
 */
import express from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { validate } from "../middleware/validate.middleware.js";
import { chat } from "../controllers/ai.controller.js";

const router = express.Router();

router.post(
  "/chat",
  requireAuth,
  validate({
    messages: { type: "array", required: true, minItems: 1 },
  }),
  chat
);

export default router;
