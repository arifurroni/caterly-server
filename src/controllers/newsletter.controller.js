/**
 * Newsletter controller.
 */
import { sendSuccess } from "../utils/api-response.js";
import * as newsletterService from "../services/newsletter.service.js";

/** POST /api/newsletter */
const subscribe = async (req, res, next) => {
  try {
    await newsletterService.subscribe(req.body.email);
    return sendSuccess(res, null, "You're subscribed! Watch your inbox for catering tips.", 201);
  } catch (error) {
    return next(error);
  }
};

export { subscribe };
