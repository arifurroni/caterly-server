/**
 * Newsletter routes.
 *   POST /api/newsletter - subscribe (validated)
 */
import express from "express";
import { validate } from "../middleware/validate.middleware.js";
import { subscribe } from "../controllers/newsletter.controller.js";

const router = express.Router();

router.post(
  "/",
  validate({
    email: { type: "email", required: true },
  }),
  subscribe
);

export default router;
