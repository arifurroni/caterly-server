/**
 * MongoDB connection using Mongoose.
 *
 * connectDB() is called once on server startup (see src/server.js).
 * It reads the connection string from the environment (.env file) -
 * the credential is never hardcoded in the code.
 */
const mongoose = require("mongoose");

const connectDB = async () => {
  const dbUri = process.env.DB_URI;

  if (!dbUri) {
    console.error("❌ DB_URI is missing. Add it to your .env file (see .env.example).");
    process.exit(1);
  }

  try {
    const conn = await mongoose.connect(dbUri);
    console.log(`✅ MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  } catch (error) {
    console.error("❌ MongoDB connection failed:", error.message);
    process.exit(1); // stop the server - it is useless without a database
  }
};

module.exports = connectDB;
