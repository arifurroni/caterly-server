/**
 * Admin controller - example of a role-protected endpoint.
 * Only users whose verified token says role = "admin" or "manager"
 * ever reach this code (see requireRole in the route file).
 */
const { sendSuccess } = require("../utils/api-response");

const getOverview = (req, res) => {
  return sendSuccess(
    res,
    {
      requestedBy: { id: req.user.id, name: req.user.name, role: req.user.role },
      stats: {
        // placeholder - real numbers come from your services/bookings later
        totalBookings: 0,
        totalRevenue: 0,
      },
    },
    "Admin overview (role check passed)"
  );
};

module.exports = { getOverview };
