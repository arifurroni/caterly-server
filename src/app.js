/**
 * Express application configuration.
 *
 * app.js only builds the app (middleware + routes) and exports it.
 * It does NOT start listening - that is server.js's job.
 * Keeping them separate makes the app testable later (e.g. with supertest).
 *
 * Middleware order matters:
 *   1. CORS           → allow the Next.js frontend to call us
 *   2. body parsing   → read JSON / form bodies
 *   3. routes         → /api/*
 *   4. notFound       → anything unmatched = 404
 *   5. errorHandler   → always last, catches everything above
 */
import express from "express";
import cors from "cors";
import routes from "./routes/index.js";
import notFound from "./middleware/not-found.middleware.js";
import errorHandler from "./middleware/error.middleware.js";
import { stripeWebhook } from "./controllers/payment.controller.js";

const app = express();

// --- CORS: only the frontend origin(s) are allowed (from .env) ---
// CLIENT_URL may list several origins, comma-separated, e.g.
//   CLIENT_URL=https://caterly.vercel.app,https://caterly-abc123.vercel.app
// A single value (the old format) keeps working unchanged.
const allowedOrigins = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const corsOptions = {
  origin: allowedOrigins,
  credentials: true, // cookies / auth headers can be sent cross-origin
};
app.use(cors(corsOptions));

// --- Stripe webhook: MUST be registered before express.json() ---
// stripe.webhooks.constructEvent verifies the Stripe-Signature header
// against the RAW request body; JSON parsing would corrupt it and make
// every signature check fail. This is the only route that needs it.
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  stripeWebhook
);

// --- Body parsing ---
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

// --- Routes ---
app.use("/api", routes);

// --- 404 + centralized error handling (must stay last) ---
app.use(notFound);
app.use(errorHandler);

export default app;
// export default app;