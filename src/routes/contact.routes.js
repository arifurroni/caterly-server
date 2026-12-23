/**
 * Contact routes.
 *   POST /api/contact - send a message (validated)
 */
import express from "express";
import { validate } from "../middleware/validate.middleware.js";
import { createMessage } from "../controllers/contact.controller.js";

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

export default router;
