/**
 * Server entry point.
 *
 * Startup order:
 *   1. load .env variables
 *   2. build the Express app (app.js)
 *   3. connect to MongoDB
 *   4. start listening on PORT
 *
 * Run with:  npm run dev   (auto-restarts on file changes)
 *       or:  npm start     (plain node)
 */
require("dotenv").config();

const app = require("./app");
const connectDB = require("./database/connection");

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB(); // exits the process if the DB is unreachable

  app.listen(PORT, () => {
    console.log(`🚀 Caterly server running on http://localhost:${PORT}`);
    console.log(`   Health check: http://localhost:${PORT}/api/health`);
    console.log(`   Environment:  ${process.env.NODE_ENV || "development"}`);
  });
};

startServer();
