/**
 * Contact service - stores messages from the public contact form.
 */
const ContactMessage = require("../models/contact.model");

const createMessage = async (data) => {
  return ContactMessage.create(data);
};

module.exports = { createMessage };
