/**
 * Newsletter controller.
 */
const { sendSuccess } = require("../utils/api-response");
const newsletterService = require("../services/newsletter.service");

/** POST /api/newsletter */
const subscribe = async (req, res, next) => {
  try {
    await newsletterService.subscribe(req.body.email);
    return sendSuccess(res, null, "You're subscribed! Watch your inbox for catering tips.", 201);
  } catch (error) {
    return next(error);
  }
};

module.exports = { subscribe };
