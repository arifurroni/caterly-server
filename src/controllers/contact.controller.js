/**
 * Contact controller.
 */
const { sendSuccess } = require("../utils/api-response");
const contactService = require("../services/contact.service");

/** POST /api/contact */
const createMessage = async (req, res, next) => {
  try {
    const message = await contactService.createMessage(req.body);
    return sendSuccess(
      res,
      { id: message._id },
      "Thanks! Your message has been sent - we'll get back to you soon.",
      201
    );
  } catch (error) {
    return next(error);
  }
};

module.exports = { createMessage };
