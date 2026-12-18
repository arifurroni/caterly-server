# Caterly Server

Express.js + MongoDB backend for the Caterly catering platform.

## Quick start

```bash
# 1. install dependencies
npm install

# 2. create your environment file (then fill in your real values)
#    copy .env.example to .env

# 3. run in development mode (auto-restarts on changes)
npm run dev

# 4. (optional) load demo catering packages
npm run seed
```

Server runs on `http://localhost:5000` by default.

## Environment variables (.env)

| Variable | Description | Example |
|---|---|---|
| `PORT` | Server port | `5000` |
| `NODE_ENV` | `development` / `production` / `test` | `development` |
| `CLIENT_URL` | Frontend origin allowed by CORS | `http://localhost:3000` |
| `AUTH_BASE_URL` | BetterAuth base URL (JWT verification) | `http://localhost:3000` |
| `DB_URI` | MongoDB connection string (**never commit this**) | `mongodb://...` |

## API

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | – | Health check (server + database status) |
| GET | `/api/auth/me` | JWT | Returns the verified profile of the caller |
| GET | `/api/admin/overview` | JWT + role `admin`/`manager` | Example role-protected endpoint |
| GET | `/api/packages` | – | Published packages; `?featured`, `?category`, `?search`, `?minPrice`, `?maxPrice`, `?sort=price_asc\|price_desc`, `?page`, `?limit` (adds `meta` when paginating) |
| GET | `/api/packages/:idOrSlug` | – | Single package by MongoDB `_id` or slug (404 if unknown) |
| GET | `/api/packages/manager/:managerId` | JWT + role `manager`/`admin` | One manager's packages incl. drafts (self only, unless admin) |
| POST | `/api/packages` | JWT + role `manager`/`admin` | Create package (`managerId` comes from the token, not the body) |
| PUT | `/api/packages/:idOrSlug` | JWT + owner/admin | Partial update of own package (whitelisted fields only) |
| DELETE | `/api/packages/:idOrSlug` | JWT + owner/admin | Delete own package |
| POST | `/api/contact` | – | Submit the contact form (`name`, `email`, `message` + optional fields) |
| POST | `/api/newsletter` | – | Subscribe to the footer newsletter (`email`; rejects duplicates) |
| POST | `/api/bookings` | JWT | Create a booking (`packageId`, `eventType`, `eventDate`, `eventLocation`, `guestCount`, `specialInstructions` — **`totalAmount`/statuses/ids are computed server-side**, amount = `pricePerPerson × guestCount`, starts `Pending`/`Pending`) |
| GET | `/api/bookings` | JWT | List bookings scoped to the caller (customer → own, manager → own + own packages', admin → all); `?status=Pending\|Confirmed\|Cancelled` |
| GET | `/api/bookings/:id` | JWT | One booking — owner, its package's manager, or admin only (403 otherwise) |
| PATCH | `/api/bookings/:id/confirm` | JWT + role `manager`/`admin` | Confirm a booking (managers: own packages only; customers can never confirm) |
| PATCH | `/api/bookings/:id/cancel` | JWT | Cancel — customers: own booking **while Pending**; managers: own packages' bookings; admins: any |

Seed the package collection with `npm run seed` (6 demo packages, idempotent).

### Authentication (BetterAuth + JWT)

The Next.js app runs **BetterAuth** (email/password + Google) on port 3000.
It signs JWTs with an asymmetric key pair stored in MongoDB and publishes the
**public** key at `GET http://localhost:3000/api/auth/jwks`.

This server verifies every token with `jose` (signature + issuer + audience)
— **no shared secret**, and nothing sent by the browser is ever trusted:

```bash
# 1. sign up / sign in on the Next.js app (BetterAuth sets a session cookie)
# 2. exchange the session for a JWT
curl http://localhost:3000/api/auth/token -H "Cookie: <session cookie>"

# 3. call a protected route
curl http://localhost:5000/api/auth/me -H "Authorization: Bearer <jwt>"
```

- **Roles** (`admin` / `manager` / `customer`) live on the user document.
  New users are always `customer` (BetterAuth `input: false` blocks
  self-assignment) — promote users by editing the `role` field in MongoDB.
- **Never** read a user id or role from `req.body` / `req.query` — use
  `req.user` (built from the verified token) instead.

### Protecting a route

```js
const { requireAuth, requireRole, assertOwnership } = require("../middleware/auth.middleware");

// any logged-in user
router.get("/bookings", requireAuth, controller.listMine);

// admin or manager only
router.get("/stats", requireAuth, requireRole("admin", "manager"), controller.stats);

// inside a controller: block access to another user's resource
assertOwnership(req.user.id, booking.userId, req.user.role); // throws 403
```

All responses use a consistent shape:

```json
{ "success": true,  "message": "...", "data": { } }
{ "success": false, "message": "...", "errors": ["..."] }
```

## Project structure

```
src/
├── server.js              # entry point: env → db → listen
├── app.js                 # express app: cors, routes, error handlers
├── database/
│   └── connection.js      # mongoose connection
├── routes/                # URL → controller mapping
│   ├── index.js           # mounts all feature routers
│   ├── health.routes.js
│   ├── auth.routes.js     # GET /api/auth/me (JWT required)
│   ├── admin.routes.js    # GET /api/admin/overview (role required)
│   ├── package.routes.js  # GET /api/packages, GET /api/packages/:slug
│   ├── contact.routes.js  # POST /api/contact
│   ├── newsletter.routes.js # POST /api/newsletter
│   └── booking.routes.js  # POST/GET /api/bookings, confirm, cancel
├── controllers/           # request/response handling
│   ├── health.controller.js
│   ├── auth.controller.js
│   ├── admin.controller.js
│   ├── package.controller.js
│   ├── contact.controller.js
│   ├── newsletter.controller.js
│   └── booking.controller.js
├── services/              # business logic
│   ├── health.service.js
│   ├── package.service.js
│   ├── contact.service.js
│   ├── newsletter.service.js
│   └── booking.service.js # amount/status rules + role-scoped access
├── models/                # mongoose schemas (package, contact, newsletter, booking)
├── scripts/
│   └── seed-packages.js   # npm run seed → demo packages
├── middleware/
│   ├── auth.middleware.js       # requireAuth / requireRole / assertOwnership
│   ├── error.middleware.js      # centralized error handler
│   ├── not-found.middleware.js  # 404 handler
│   └── validate.middleware.js   # basic body validation
└── utils/
    ├── api-response.js    # sendSuccess / sendError helpers
    └── api-error.js       # ApiError class with status codes
```

## Adding a new feature (example: services)

1. `src/services/service.service.js` — business logic
2. `src/controllers/service.controller.js` — thin HTTP layer
3. `src/routes/service.routes.js` — define endpoints (+ `validate(...)` for bodies)
4. `src/routes/index.js` — `router.use("/services", serviceRoutes)`
