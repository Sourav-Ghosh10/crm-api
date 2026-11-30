const mongoose = require('mongoose');
const { SUPPORT_TICKET_STATUS, SUPPORT_TICKET_PRIORITY } = require('../config/constants');

const supportTicketMessageSchema = new mongoose.Schema(
  {
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    senderType: {
      type: String,
      enum: ['employee', 'client', 'admin'],
      default: 'employee',
    },
    text: {
      type: String,
      required: true,
      trim: true,
    },
    attachments: [
      {
        name: { type: String },
        url: { type: String },
        fileType: { type: String },
      },
    ],
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const supportTicketSchema = new mongoose.Schema(
  {
    ticketNumber: {
      type: String,
      unique: true,
      index: true,
    },
    subject: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: Object.values(SUPPORT_TICKET_STATUS),
      default: SUPPORT_TICKET_STATUS.OPEN,
      index: true,
    },
    priority: {
      type: String,
      enum: Object.values(SUPPORT_TICKET_PRIORITY),
      default: SUPPORT_TICKET_PRIORITY.MEDIUM,
      index: true,
    },
    category: {
      type: String,
      default: 'general',
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    userType: {
      type: String,
      enum: ['employee', 'client', 'admin'],
      default: 'employee',
    },
    source: {
      type: String,
      default: 'employee-portal',
    },
    isUrgent: {
      type: Boolean,
      default: false,
    },
    attachments: [
      {
        name: { type: String },
        url: { type: String },
        fileType: { type: String },
      },
    ],
    messages: [supportTicketMessageSchema],
    resolvedAt: {
      type: Date,
    },
    closedAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
  }
);

// Auto-generate ticketNumber (e.g. TCK-1001) before save
supportTicketSchema.pre('save', async function () {
  if (!this.ticketNumber) {
    try {
      const count = await this.constructor.countDocuments();
      this.ticketNumber = `TCK-${1000 + count + 1}`;
    } catch {
      this.ticketNumber = `TCK-${Date.now().toString().slice(-6)}`;
    }
  }
});

const SupportTicket = mongoose.model('SupportTicket', supportTicketSchema);

module.exports = SupportTicket;
