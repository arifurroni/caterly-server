/**
 * Package model - a catering package offered on the public website
 * and managed by managers through the package management API.
 * Collection: `packages`
 *
 * Website fields (slug/tagline/menu/...) and management fields
 * (managerId/isPublished/menuItems/...) live side by side in one
 * document so the public site and the manager API share one source
 * of truth. `createdAt` comes from `timestamps: true`.
 */
const mongoose = require("mongoose");

// Website menu: simple named sections with string items
const menuSectionSchema = new mongoose.Schema(
  {
    section: { type: String, required: true, trim: true },
    items: [{ type: String, trim: true }],
  },
  { _id: false }
);

// Management menu item: one dish with its own metadata
// (`image` is optional per spec)
const menuItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    image: { type: String, trim: true, default: "" }, // optional
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    category: { type: String, required: true, trim: true, maxlength: 50 },
  },
  { _id: false }
);

const packageSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    // Not part of the management API - empty for manager-created packages
    tagline: { type: String, default: "", trim: true },
    category: {
      type: String,
      required: true,
      enum: ["wedding", "corporate", "birthday", "boxed-meals", "dessert", "cultural"],
    },
    pricePerPerson: { type: Number, required: true, min: 0 },
    // The management API accepts `minimumGuests`; the service maps it here
    // so the website keeps reading minGuests/maxGuests as before.
    minGuests: { type: Number, required: true, min: 1 },
    // Not part of the management API - 0 means "not specified" yet
    maxGuests: { type: Number, default: 0, min: 0 },
    servingTime: { type: String, default: "" }, // e.g. "3 hours service"
    rating: { type: Number, default: 4.8, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    featured: { type: Boolean, default: false },
    popular: { type: Boolean, default: false },
    image: { type: String, required: true }, // e.g. /images/package-wedding.jpg
    description: { type: String, required: true, maxlength: 2000 },
    highlights: [{ type: String }],
    includes: [{ type: String }],
    menu: [menuSectionSchema],

    // --- package management API fields ---
    // Owner of the package (set from the verified JWT, never from the body)
    managerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    // Draft packages (isPublished: false) are hidden from public queries
    isPublished: { type: Boolean, default: true, index: true },
    // Embedded menu items - no separate menu collection (per spec)
    menuItems: { type: [menuItemSchema], default: [] },
    additionalInformation: { type: String, default: "", trim: true, maxlength: 2000 },
  },
  { timestamps: true } // adds createdAt / updatedAt
);

module.exports = mongoose.model("Package", packageSchema);
