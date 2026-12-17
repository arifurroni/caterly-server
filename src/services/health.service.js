/**
 * Health check service.
 *
 * Services hold business logic so controllers stay thin
 * (controller = "read request / send response", service = "do the work").
 */
const mongoose = require("mongoose");

// mongoose.connection.readyState values → readable names
const DB_STATES = {
  0: "disconnected",
  1: "connected",
  2: "connecting",
  3: "disconnecting",
};

const getHealthStatus = () => {
  return {
    status: "ok",
    uptime: Math.round(process.uptime()), // seconds the server has been running
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || "development",
    database: DB_STATES[mongoose.connection.readyState] || "unknown",
  };
};

module.exports = { getHealthStatus };
