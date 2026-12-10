const Joi = require('joi');
const { objectIdSchema } = require('./commonValidator');

// Query parameters for listing users
const userQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  role: Joi.string(),
  roleId: Joi.string(),
  department: Joi.string(),
  location: Joi.string().max(100),
  employmentType: Joi.string().valid('full-time', 'part-time', 'contract', 'intern'),
  isActive: Joi.boolean(),
  search: Joi.string().max(100),
  sortBy: Joi.string().valid('firstName', 'lastName', 'createdAt', 'employeeId'),
  order: Joi.string().valid('asc', 'desc').default('desc'),
});

// Status toggle query schema
const statusToggleSchema = Joi.object({
  isActive: Joi.boolean().required(),
});

// Create user schema
const createUserSchema = Joi.object({
  employeeId: Joi.string()
    .uppercase()
    .trim()
    .required(),
  username: Joi.string()
    .lowercase()
    .trim()
    .min(3)
    .max(50)
    .required()
    .pattern(/^[a-z0-9._-]+$/)
    .message('Username can only contain lowercase letters, numbers, and .-_'),
  password: Joi.string()
    .min(8)
    .max(100)
    .required()
    .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .message('Password must contain uppercase, lowercase, number, and special character'),
  personalInfo: Joi.object({
    firstName: Joi.string().trim().max(50).required(),
    lastName: Joi.string().trim().max(50).required(),
    email: Joi.string().email().lowercase().trim().required(),
    phone: Joi.string().pattern(/^[+]?[\d\s-]{10,15}$/),
    dateOfBirth: Joi.date().max('now').iso(),
    address: Joi.object({
      street: Joi.string().max(200),
      city: Joi.string().max(100),
      state: Joi.string().max(100),
      country: Joi.string().max(100),
      zipCode: Joi.string().max(20),
    }),
    emergencyContact: Joi.object({
      name: Joi.string().max(100),
      relationship: Joi.string().max(50),
      phone: Joi.string().pattern(/^[+]?[\d\s-]{10,15}$/),
    }),
  }).required(),
  employment: Joi.object({
    role: Joi.string().default('employee'),
    roleId: objectIdSchema.allow(null),
    department: Joi.string().max(100),
    designation: Joi.string().max(100),
    dateOfJoining: Joi.date().iso(),
    employmentType: Joi.string().valid('full-time', 'part-time', 'contract', 'intern').default('full-time'),
    reportingManager: objectIdSchema.allow(null),
    uanNumber: Joi.string().allow('', null).max(50),
    esiNumber: Joi.string().allow('', null).max(50),
    bankAccountNo: Joi.string().allow('', null).max(50),
    bankName: Joi.string().allow('', null).max(100),
    ifscCode: Joi.string().allow('', null).max(20),
    panNumber: Joi.string().allow('', null).max(20),
    location: Joi.string().max(100),
    timezone: Joi.string().max(100).default('Asia/Kolkata'),
    workingHours: Joi.object({
      startTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/),
      endTime: Joi.string().pattern(/^([01]\d|2[0-3]):([0-5]\d)$/),
      weeklyOff: Joi.array().items(
        Joi.string().valid(
          'Sunday',
          'Monday',
          'Tuesday',
          'Wednesday',
          'Thursday',
          'Friday',
          'Saturday'
        )
      ),
    }),
  }),
  allowedIPs: Joi.array().items(Joi.string().ip({ version: ['ipv4', 'ipv6'] })),
  allowedLocations: Joi.array().items(Joi.string().allow('', null)).default([]),
  leaveBalance: Joi.object({
    casual: Joi.number().integer().min(0).max(100),
    sick: Joi.number().integer().min(0).max(100),
    earned: Joi.number().integer().min(0).max(100),
    compOff: Joi.number().integer().min(0).max(100),
  }),
  isAdmin: Joi.boolean().default(false),
  isHolidayApplicable: Joi.boolean(),
  isPaidLeaveApplicable: Joi.boolean(),
  totalLeaveBalance: Joi.number().min(0),
  permissions: Joi.object({
    modules: Joi.array().items(Joi.string()),
    canApproveLeave: Joi.boolean(),
    canApproveReimbursement: Joi.boolean(),
    canManageSchedule: Joi.boolean(),
    canViewReports: Joi.boolean(),
  }),
});

// Update user schema (all fields optional, password and employeeId forbidden)
const updateUserSchema = createUserSchema.fork(
  ['employeeId', 'username', 'password', 'personalInfo', 'personalInfo.firstName', 'personalInfo.lastName', 'personalInfo.email', 'employment', 'allowedIPs', 'allowedLocations', 'leaveBalance', 'isAdmin', 'isHolidayApplicable', 'permissions'],
  (schema) => schema.optional()
)
  .keys({
    password: Joi.any().forbidden(),
    employeeId: Joi.any().forbidden(),
  });

const idParamSchema = Joi.object({
  id: objectIdSchema.required(),
});

const documentIdParamSchema = Joi.object({
  id: objectIdSchema.required(),
  docId: objectIdSchema.required(),
});

const changePasswordSchema = Joi.object({
  password: Joi.string().min(6).max(100).required().messages({
    'string.min': 'Password must be at least 6 characters long',
    'any.required': 'Password is required'
  }),
  confirmPassword: Joi.string().valid(Joi.ref('password')).required().messages({
    'any.only': 'Confirm password must match password',
    'any.required': 'Confirm password is required'
  })
});

const adjustTimezoneHoursSchema = Joi.object({
  timezone: Joi.string().trim().required().messages({
    'any.required': 'Timezone is required',
    'string.empty': 'Timezone cannot be empty',
  }),
  direction: Joi.string().valid('add', 'subtract').required().messages({
    'any.required': 'Direction ("add" or "subtract") is required',
    'any.only': 'Direction must be either "add" or "subtract"',
  }),
  hours: Joi.number().integer().min(0).max(23).default(0),
  minutes: Joi.number().integer().min(0).max(59).default(0),
  syncFutureSchedules: Joi.boolean().default(true),
}).custom((value, helpers) => {
  if ((value.hours || 0) === 0 && (value.minutes || 0) === 0) {
    return helpers.message('Please specify at least 1 minute or 1 hour to adjust');
  }
  return value;
});

module.exports = {
  userQuerySchema,
  createUserSchema,
  updateUserSchema,
  idParamSchema,
  documentIdParamSchema,
  statusToggleSchema,
  changePasswordSchema,
  adjustTimezoneHoursSchema,
};
