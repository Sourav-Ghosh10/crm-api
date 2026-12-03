const SalaryConfig = require('../models/SalaryConfig');
const { NotFoundError, BadRequestError } = require('../utils/errors');
const logger = require('../utils/logger');

const salaryConfigService = {
  getConfigs: async ({ page, limit, filters }) => {
    const query = {};
    if (filters.isActive !== undefined) query.isActive = filters.isActive;
    if (filters.employeeId) query.employeeId = filters.employeeId;
    if (filters.employeeIds && filters.employeeIds.length > 0) {
      query.employeeId = { $in: filters.employeeIds };
    }

    const [configs, total] = await Promise.all([
      SalaryConfig.find(query)
        .populate('employeeId', 'personalInfo employment')
        .populate('items.masterId')
        .sort({ effectiveFrom: -1, createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      SalaryConfig.countDocuments(query),
    ]);

    return { configs, total };
  },

  getConfigById: async (id) => {
    const config = await SalaryConfig.findById(id)
      .populate('employeeId', 'personalInfo employment')
      .populate('items.masterId')
      .lean();
    if (!config) {
      throw new NotFoundError('Salary configuration not found');
    }
    return config;
  },

  getLatestConfigByEmployee: async (employeeId) => {
    const config = await SalaryConfig.findOne({ employeeId, isActive: true })
      .populate('items.masterId')
      .sort({ effectiveFrom: -1 })
      .lean();
    return config;
  },

  previewConfig: async (data) => {
    const { monthlyCTC, items, effectiveFrom } = data;
    const AllowanceDeductionMaster = require('../models/AllowanceDeductionMaster');
    const { calculatePayslipComponents, resolveSalaryConfigMastersForDate } = require('./payslipService');
    
    // Fetch all referenced masters
    const masterIds = (items || []).map(i => i.masterId);
    const masters = await AllowanceDeductionMaster.find({ _id: { $in: masterIds } }).lean();
    
    const masterMap = {};
    masters.forEach(m => { masterMap[m._id.toString()] = m; });

    // Assemble a temporary salary config object
    const tempConfig = {
      monthlyCTC: monthlyCTC || 0,
      items: (items || []).map(i => ({
        masterId: masterMap[i.masterId.toString()],
        overrideValue: i.overrideValue,
        isActive: i.isActive
      })).filter(i => i.masterId) // filter out if master not found
    };

    const targetDate = effectiveFrom ? new Date(`${String(effectiveFrom).slice(0, 10)}T23:59:59.999Z`) : new Date();
    const resolvedConfig = resolveSalaryConfigMastersForDate(tempConfig, targetDate);

    // calculatePayslipComponents(salaryConfig, totalDays, daysWorked, manualOverrides)
    return calculatePayslipComponents(resolvedConfig, 30, 30, {});
  },

  createConfig: async (data) => {
    const latestConfig = await SalaryConfig.findOne({ employeeId: data.employeeId })
      .sort({ effectiveFrom: -1, createdAt: -1 })
      .lean();

    if (latestConfig && data.effectiveFrom) {
      const newEffDay = new Date(data.effectiveFrom).toISOString().slice(0, 10);
      const prevEffDay = new Date(latestConfig.effectiveFrom).toISOString().slice(0, 10);
      if (newEffDay <= prevEffDay) {
        throw new BadRequestError(
          `New salary revision Effective From date (${newEffDay}) must be after the previous effective date (${prevEffDay}).`
        );
      }
    }

    // If setting a new config as active, deactivate previous active configs for same employee
    if (data.isActive) {
      await SalaryConfig.updateMany(
        { employeeId: data.employeeId, isActive: true },
        { isActive: false }
      );
    }

    const config = await SalaryConfig.create(data);
    logger.info(`Salary configuration created for employee: ${data.employeeId}`);
    return config;
  },

  updateConfig: async (id, data) => {
    const config = await SalaryConfig.findByIdAndUpdate(
      id,
      { ...data, updatedAt: new Date() },
      { new: true, runValidators: true }
    );

    if (!config) {
      throw new NotFoundError('Salary configuration not found');
    }

    logger.info(`Salary configuration updated: ${id}`);
    return config;
  },

  deleteConfig: async (id) => {
    const config = await SalaryConfig.findByIdAndDelete(id);
    if (!config) {
      throw new NotFoundError('Salary configuration not found');
    }
    logger.info(`Salary configuration deleted: ${id}`);
    return config;
  }
};

module.exports = salaryConfigService;
