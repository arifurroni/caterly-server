/**
 * Newsletter subscriber model.
 * Collection: `newsletters`
 */
import mongoose from "mongoose";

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

export default mongoose.model("Newsletter", newsletterSchema);
