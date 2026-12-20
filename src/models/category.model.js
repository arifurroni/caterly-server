/**
 * Category model - a catering category the admin can manage.
 * Collection: `categories`
 *
 * Packages reference a category by its `slug` string (the field the
 * website already filters on), so a slug is generated once on create
 * and NEVER changes - renaming a category must not break packages.
 */
const mongoose = require("mongoose");

const categorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 50 },
    slug: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 60,
      unique: true,
    },
    description: { type: String, default: "", trim: true, maxlength: 200 },
  },
  { timestamps: true } // adds createdAt / updatedAt
);

module.exports = mongoose.model("Category", categorySchema);
