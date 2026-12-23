/**
 * Booking model - a customer's request to book a catering package.
 * Collection: `bookings`
 *
 * Security invariants (enforced by booking.service.js, never by the
 * client - the request body cannot set any of these):
 *   - totalAmount is ALWAYS pricePerPerson * guestCount, computed
 *     on the backend from the package document.
 *   - customerId comes from the verified JWT, managerId from the
 *     package document.
 *   - every booking starts as bookingStatus "Pending" and
 *     paymentStatus "Pending"; only managers/admins may confirm.
 */
import mongoose from "mongoose";

/** Allowed event types (single source of truth, shared with the service). */
const EVENT_TYPES = ["wedding", "corporate", "birthday", "cultural", "other"];

const bookingSchema = new mongoose.Schema(
  {
    packageId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Package",
      required: true,
      index: true,
    },
    // Who made the booking - always the verified JWT user
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    // Owner of the booked package (null for seeded website packages)
    managerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true,
    },
    eventType: { type: String, required: true, enum: EVENT_TYPES },
    eventDate: { type: Date, required: true },
    eventLocation: { type: String, required: true, trim: true, maxlength: 300 },
    guestCount: { type: Number, required: true, min: 1 },
    specialInstructions: { type: String, default: "", trim: true, maxlength: 2000 },

    // Backend-computed price (pricePerPerson * guestCount) - NEVER
    // taken from the request body
    totalAmount: { type: Number, required: true, min: 0 },

    bookingStatus: {
      type: String,
      enum: ["Pending", "Confirmed", "Cancelled"],
      default: "Pending",
    },
    paymentStatus: {
      type: String,
      enum: ["Pending", "Paid", "Failed"],
      default: "Pending",
    },

    // Event workflow, only meaningful once bookingStatus is Confirmed.
    // The BACKEND moves this forward (Confirmed -> Preparation ->
    // In Progress -> Completed) - the request body is never trusted.
    // null = not confirmed yet; confirmed bookings without an explicit
    // value read as "Confirmed" (see booking.service present()).
    eventStatus: {
      type: String,
      enum: ["Confirmed", "Preparation", "In Progress", "Completed"],
      default: null,
    },
  },
  { timestamps: true } // adds createdAt / updatedAt
);

const Booking = mongoose.model("Booking", bookingSchema);

export { EVENT_TYPES };
export default Booking;
