const Joi = require('joi');

const payrollValidator = {
  // Allowance Deduction Master
  createMasterSchema: Joi.object({
    name: Joi.string().required().trim(),
    code: Joi.string().required().uppercase().trim(),
    type: Joi.string().valid('ALLOWANCE', 'DEDUCTION').required(),
    calculationType: Joi.string().valid('FIXED', 'PERCENTAGE', 'SLAB').default('FIXED'),
    percentageOf: Joi.string().valid('CTC', 'BASIC', 'GROSS').default('CTC'),
    value: Joi.number().min(0).required(),
    slabs: Joi.array().items(Joi.object({
      minAmount: Joi.number().min(0).required(),
      maxAmount: Joi.number().min(0).allow(null),
      fixedAmount: Joi.number().min(0).required(),
    })).optional(),
    isBalancing: Joi.boolean().default(false),
    isTaxable: Joi.boolean().default(false),
    netPayDeductionMode: Joi.string().valid('FULL', 'HALF').default('FULL'),
    isActive: Joi.boolean().default(true),
    displayOrder: Joi.number().default(0),
    effectiveFrom: Joi.date().optional(),
  }),

  updateMasterSchema: Joi.object({
    name: Joi.string().trim(),
    code: Joi.string().uppercase().trim(),
    type: Joi.string().valid('ALLOWANCE', 'DEDUCTION'),
    calculationType: Joi.string().valid('FIXED', 'PERCENTAGE', 'SLAB'),
    percentageOf: Joi.string().valid('CTC', 'BASIC', 'GROSS'),
    value: Joi.number().min(0),
    slabs: Joi.array().items(Joi.object({
      minAmount: Joi.number().min(0).required(),
      maxAmount: Joi.number().min(0).allow(null),
      fixedAmount: Joi.number().min(0).required(),
    })),
    isBalancing: Joi.boolean(),
    isTaxable: Joi.boolean(),
    netPayDeductionMode: Joi.string().valid('FULL', 'HALF'),
    isActive: Joi.boolean(),
    displayOrder: Joi.number(),
    effectiveFrom: Joi.date().optional(),
    saveAsRevision: Joi.boolean().optional(),
  }),

  // Salary Config
  createSalaryConfigSchema: Joi.object({
    employeeId: Joi.string().pattern(/^[0-9a-fA-F]{24}$/).required(),
    monthlyCTC: Joi.number().min(0).required(),
    effectiveFrom: Joi.date().required(),
    isActive: Joi.boolean().default(true),
    items: Joi.array().items(Joi.object({
      masterId: Joi.string().pattern(/^[0-9a-fA-F]{24}$/).required(),
      overrideValue: Joi.number().min(0).allow(null),
      isActive: Joi.boolean().default(true),
    })),
  }),

  updateSalaryConfigSchema: Joi.object({
    monthlyCTC: Joi.number().min(0),
    effectiveFrom: Joi.date(),
    isActive: Joi.boolean(),
    items: Joi.array().items(Joi.object({
      masterId: Joi.string().pattern(/^[0-9a-fA-F]{24}$/),
      overrideValue: Joi.number().min(0).allow(null),
      isActive: Joi.boolean(),
    })),
  }),

  // Payslip
  generatePayslipSchema: Joi.object({
    employeeId: Joi.string().pattern(/^[0-9a-fA-F]{24}$/).required(),
    month: Joi.number().min(1).max(12).required(),
    year: Joi.number().integer().required(),
    totalDays: Joi.number().min(1).max(31).required(),
    daysWorked: Joi.number().min(0).max(31).required(),
    lopDays: Joi.number().integer().min(0).default(0),
    manualOverrides: Joi.object().pattern(
      /^[0-9a-fA-F]{24}$/,
      Joi.number().min(0)
    ).optional().default({}),
    additionalEarnings: Joi.array().items(Joi.object({
      name: Joi.string().required(),
      amount: Joi.number().min(0).required(),
      code: Joi.string().optional()
    })).optional().default([]),
  }),

  updatePayslipStatusSchema: Joi.object({
    status: Joi.string().valid('DRAFT', 'FINALIZED', 'CANCELLED').required(),
  }),

  updatePayslipSchema: Joi.object({
    totalDays: Joi.number().min(1).max(31).optional(),
    daysWorked: Joi.number().min(0).max(31).optional(),
    lopDays: Joi.number().integer().min(0).optional(),
    items: Joi.array().items(Joi.object({
      masterId: Joi.string().pattern(/^[0-9a-fA-F]{24}$/).allow(null, '').optional(),
      name: Joi.string().trim().min(1).required(),
      code: Joi.string().trim().min(1).required(),
      type: Joi.string().valid('ALLOWANCE', 'DEDUCTION').required(),
      amount: Joi.number().min(0).required(),
      netPayDeductionMode: Joi.string().valid('FULL', 'HALF').optional(),
      isManualOverride: Joi.boolean().optional(),
    })).min(1).required(),
  }),
};

module.exports = payrollValidator;
