/**
 * Contact controller.
 */
import { sendSuccess } from "../utils/api-response.js";
import * as contactService from "../services/contact.service.js";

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

export { createMessage };
