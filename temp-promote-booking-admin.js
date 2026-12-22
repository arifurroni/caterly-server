/**
 * One-off maintenance: ensure the booking-e2e suite's test users exist
 * and that booking-admin@test.com has the admin role.
 * Safe: only touches the two booking-* test accounts.
 */
require("dotenv").config();
const mongoose = require("mongoose");

(async () => {
  await mongoose.connect(process.env.DB_URI);
  const users = mongoose.connection.collection("user");

  const admin = await users.findOne({ email: "booking-admin@test.com" });
  if (!admin) {
    console.log("booking-admin@test.com not found - create it via sign-up first");
    process.exit(1);
  }
  if (admin.role !== "admin") {
    await users.updateOne({ email: "booking-admin@test.com" }, { $set: { role: "admin" } });
    console.log("promoted booking-admin@test.com -> admin");
  } else {
    console.log("booking-admin@test.com already admin");
  }

  const c2 = await users.findOne({ email: "booking-customer2@test.com" });
  console.log("booking-customer2@test.com:", c2 ? "exists" : "MISSING");

  await mongoose.disconnect();
})();
