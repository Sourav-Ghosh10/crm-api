const Joi = require('joi');
const { objectIdSchema } = require('./commonValidator');

const checkInSchema = Joi.object({
  deviceInfo: Joi.string().max(200),
  device: Joi.string().valid('mobile', 'desktop', 'tablet').optional().allow('', null),
  remarks: Joi.string().max(500),
  latitude: Joi.number().min(-90).max(90).optional().allow(null),
  longitude: Joi.number().min(-180).max(180).optional().allow(null),
  ip: Joi.string().optional().allow('', null),
});

const checkOutSchema = Joi.object({
  deviceInfo: Joi.string().max(200),
  device: Joi.string().valid('mobile', 'desktop', 'tablet').optional().allow('', null),
  latitude: Joi.number().min(-90).max(90).optional().allow(null),
  longitude: Joi.number().min(-180).max(180).optional().allow(null),
  ip: Joi.string().optional().allow('', null),
});

const attendanceQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  employeeId: objectIdSchema,
  userId: objectIdSchema,
  startDate: Joi.date().iso(),
  endDate: Joi.date().iso().min(Joi.ref('startDate')),
  status: Joi.string().valid('present', 'absent', 'half-day', 'on-leave', 'holiday', 'weekend', 'client-visit', 'Late'),
  search: Joi.string().max(100),
  department: Joi.string().max(100),
  designation: Joi.string().max(100),
  location: Joi.string().max(100),
  isClockedIn: Joi.boolean(),
  isOnBreak: Joi.boolean(),
});

const correctLogoutSchema = Joi.object({
  shiftId: objectIdSchema.required(),
  logoutTime: Joi.date().iso().required(),
  shiftDate: Joi.string().required(),
  reason: Joi.string().required().max(200),
  remarks: Joi.string().allow('').max(500),
});

const dailyTimelineSchema = Joi.object({
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).required().messages({
    'string.pattern.base': 'Date must be in YYYY-MM-DD format'
  }),
  userId: objectIdSchema.required()
});

const manualUpdateSchema = Joi.object({
  employeeId: objectIdSchema.required(),
  date: Joi.string().required(),
  checkInTime: Joi.date().iso().allow(null, '').optional(),
  checkOutTime: Joi.date().iso().allow(null, '').optional(),
  status: Joi.string().valid('present', 'absent', 'half-day', 'on-leave', 'holiday', 'weekend', 'client-visit', 'Late', 'late').optional(),
  remarks: Joi.string().allow('', null).max(500).optional(),
  clearPunches: Joi.boolean().optional(),
});

module.exports = {
  checkInSchema,
  checkOutSchema,
  attendanceQuerySchema,
  correctLogoutSchema,
  dailyTimelineSchema,
  manualUpdateSchema,
};
