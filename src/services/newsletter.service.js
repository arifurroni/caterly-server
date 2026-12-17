/**
 * Newsletter service - subscribes an email to the mailing list.
 */
const Newsletter = require("../models/newsletter.model");

const subscribe = async (email) => {
  // duplicate email -> MongoDB unique index error (11000),
  // translated to a friendly 409 by the central error handler
  return Newsletter.create({ email });
};

module.exports = { subscribe };
