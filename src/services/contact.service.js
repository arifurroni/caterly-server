/**
 * Contact service - stores messages from the public contact form.
 */
import ContactMessage from "../models/contact.model.js";

const createMessage = async (data) => {
  return ContactMessage.create(data);
};

export { createMessage };
