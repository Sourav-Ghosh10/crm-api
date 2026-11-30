const mongoose = require('mongoose');

const supportSettingsSchema = new mongoose.Schema(
  {
    supportEmail: {
      type: String,
      default: 'support@codecit.in',
      trim: true,
    },
    supportPhone: {
      type: String,
      default: '+91 9876543210',
      trim: true,
    },
    supportMessage: {
      type: String,
      default: 'Our dedicated IT & HR support team is available Mon-Fri 9AM-6PM IST.',
      trim: true,
    },
    allowUrgentEmail: {
      type: Boolean,
      default: true,
    },
    clientSupportEnabled: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

const SupportSettings = mongoose.model('SupportSettings', supportSettingsSchema);

module.exports = SupportSettings;
