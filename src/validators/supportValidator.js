const Joi = require('joi');
const { SUPPORT_TICKET_STATUS, SUPPORT_TICKET_PRIORITY } = require('../config/constants');

const createTicketSchema = Joi.object({
  subject: Joi.string().required().trim().min(3).max(200),
  message: Joi.string().required().trim().min(5),
  priority: Joi.string()
    .valid(...Object.values(SUPPORT_TICKET_PRIORITY))
    .default(SUPPORT_TICKET_PRIORITY.MEDIUM),
  category: Joi.string().allow('', null).default('general'),
  source: Joi.string().allow('', null).default('employee-portal'),
  userType: Joi.string().valid('employee', 'client', 'admin').default('employee'),
  isUrgent: Joi.boolean().default(false),
  attachments: Joi.array()
    .items(
      Joi.object({
        name: Joi.string().allow('', null),
        url: Joi.string().required(),
        fileType: Joi.string().allow('', null),
      })
    )
    .default([]),
});

const replyTicketSchema = Joi.object({
  text: Joi.string().required().trim().min(1),
  senderType: Joi.string().valid('employee', 'client', 'admin').default('employee'),
  attachments: Joi.array()
    .items(
      Joi.object({
        name: Joi.string().allow('', null),
        url: Joi.string().required(),
        fileType: Joi.string().allow('', null),
      })
    )
    .default([]),
});

const updateStatusSchema = Joi.object({
  status: Joi.string()
    .valid(...Object.values(SUPPORT_TICKET_STATUS))
    .required(),
});

const assignTicketSchema = Joi.object({
  adminId: Joi.string().required(),
});

const updateSettingsSchema = Joi.object({
  supportEmail: Joi.string().email().allow('', null),
  supportPhone: Joi.string().allow('', null),
  supportMessage: Joi.string().allow('', null),
  allowUrgentEmail: Joi.boolean(),
  clientSupportEnabled: Joi.boolean(),
});

module.exports = {
  createTicketSchema,
  replyTicketSchema,
  updateStatusSchema,
  assignTicketSchema,
  updateSettingsSchema,
};
