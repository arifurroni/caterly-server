/**
 * Manager dashboard routes - EVERY route requires a verified JWT
 * with role manager or admin (customers get 403).
 *
 *   GET /api/manager/overview  - statistics + revenue overview
 *   GET /api/manager/bookings  - booking requests for own packages
 *     query: status=Pending|Confirmed|Cancelled
 *   GET /api/manager/payments  - completed bookings awaiting payment,
 *                                payment history and revenue totals
 *
 * READ-ONLY by design: there is no endpoint here that changes a
 * booking's price or paymentStatus - those transitions belong to the
 * backend booking routes / a future payment gateway flow.
 */
import express from "express";
import { requireAuth, requireRole } from "../middleware/auth.middleware.js";
import {
  getOverview,
  listBookings,
  getPayments,
} from "../controllers/manager.controller.js";

const router = express.Router();

router.get("/overview", requireAuth, requireRole("manager", "admin"), getOverview);
router.get("/bookings", requireAuth, requireRole("manager", "admin"), listBookings);
router.get("/payments", requireAuth, requireRole("manager", "admin"), getPayments);

export default router;
