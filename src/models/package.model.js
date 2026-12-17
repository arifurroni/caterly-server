/**
 * Package model - a catering package offered on the public website.
 * Collection: `packages`
 */
const mongoose = require("mongoose");

const menuSectionSchema = new mongoose.Schema(
  {
    section: { type: String, required: true, trim: true },
    items: [{ type: String, trim: true }],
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
    name: { type: String, required: true, trim: true },
    tagline: { type: String, required: true, trim: true },
    category: {
      type: String,
      required: true,
      enum: ["wedding", "corporate", "birthday", "boxed-meals", "dessert", "cultural"],
    },
    pricePerPerson: { type: Number, required: true, min: 0 },
    minGuests: { type: Number, required: true, min: 1 },
    maxGuests: { type: Number, required: true, min: 1 },
    servingTime: { type: String, default: "" }, // e.g. "3 hours service"
    rating: { type: Number, default: 4.8, min: 0, max: 5 },
    reviewCount: { type: Number, default: 0, min: 0 },
    featured: { type: Boolean, default: false },
    popular: { type: Boolean, default: false },
    image: { type: String, required: true }, // e.g. /images/package-wedding.jpg
    description: { type: String, required: true },
    highlights: [{ type: String }],
    includes: [{ type: String }],
    menu: [menuSectionSchema],
  },
  { timestamps: true }
);

module.exports = mongoose.model("Package", packageSchema);
