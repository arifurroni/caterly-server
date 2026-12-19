/**
 * One-off cleanup for manager-dashboard test data:
 * deletes bookings + packages created by manager-api-tests.ps1
 * (packages named "Manager Test*" and the bookings that point at them).
 * Leaves real/legacy data (seed packages, customer dashboard bookings) alone.
 */
require("dotenv").config();
const mongoose = require("mongoose");

const run = async () => {
  await mongoose.connect(process.env.DB_URI);
  const db = mongoose.connection.db;

  const pkgs = await db
    .collection("packages")
    .find({ name: { $regex: "^Manager Test" } })
    .toArray();
  const ids = pkgs.map((p) => p._id);

  const bookings = await db
    .collection("bookings")
    .find({ packageId: { $in: ids } })
    .toArray();

  const bRes = await db.collection("bookings").deleteMany({ _id: { $in: bookings.map((b) => b._id) } });
  const pRes = await db.collection("packages").deleteMany({ _id: { $in: ids } });

  console.log(`deleted ${bRes.deletedCount} bookings, ${pRes.deletedCount} packages`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
