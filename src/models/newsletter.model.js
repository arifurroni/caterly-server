/**
 * Newsletter subscriber model.
 * Collection: `newsletters`
 */
const mongoose = require("mongoose");

const newsletterSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true, // one subscription per email (duplicate => 409)
      trim: true,
      lowercase: true,
      maxlength: 200,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Newsletter", newsletterSchema);
