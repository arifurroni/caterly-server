/**
 * AI controller - thin HTTP layer over ai.service.
 *
 * POST /api/ai/chat is read-only: it returns a Gemini-generated reply
 * and has no side effects on bookings, payments, or any other data.
 * Body: { messages: [{ role: "user" | "model", content: string }, ...] }
 */
const { sendSuccess } = require("../utils/api-response");
const aiService = require("../services/ai.service");

const chat = async (req, res, next) => {
  try {
    const result = await aiService.chat(req.body?.messages);
    return sendSuccess(res, result, "Reply generated");
  } catch (error) {
    return next(error);
  }
};

module.exports = { chat };
