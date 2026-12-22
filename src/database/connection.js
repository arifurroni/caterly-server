/**
 * MongoDB connection using Mongoose.
 *
 * connectDB() is called once on server startup (see src/server.js).
 * It reads the connection string from the environment (.env file) -
 * the credential is never hardcoded in the code.
 *
 * Serverless notes (Vercel):
 *   - process.exit() is NEVER called here. On Vercel the function
 *     process must keep running so requests can still be served (and
 *     report a proper error) even if the DB is down.
 *   - the connect promise is cached on globalThis so warm invocations
 *     reuse one connection instead of opening a new one per request.
 *     A failed attempt clears the cache so the next request retries.
 */
const mongoose = require("mongoose");

// Reuse the connection across hot reloads / serverless invocations.
const globalWithMongoose = global;

const connectDB = async () => {
  if (!globalWithMongoose._mongooseConnectPromise) {
    const dbUri = process.env.DB_URI;

    if (!dbUri) {
      // Throw instead of exiting: the caller decides what to do
      // (server.js exits locally, continues on Vercel).
      throw new Error("DB_URI is missing. Add it to your .env file (see .env.example).");
    }

    // Optional DB_NAME: if the URI has no database in its path,
    // MongoDB defaults to "test" - DB_NAME lets production pin a
    // real database name without changing the URI.
    globalWithMongoose._mongooseConnectPromise = mongoose
      .connect(dbUri, process.env.DB_NAME ? { dbName: process.env.DB_NAME } : undefined)
      .then((conn) => {
        console.log(`✅ MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
        return conn.connection;
      })
      .catch((error) => {
        console.error("❌ MongoDB connection failed:", error.message);
        delete globalWithMongoose._mongooseConnectPromise; // allow retry
        throw error;
      });
  }

  return globalWithMongoose._mongooseConnectPromise;
};

module.exports = connectDB;
