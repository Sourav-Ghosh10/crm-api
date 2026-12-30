const SalaryConfig = require('../models/SalaryConfig');
const User = require('../models/User');
const { NotFoundError, BadRequestError } = require('../utils/errors');
const logger = require('../utils/logger');

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const isLocationRestricted = (user) => {
  if (!user) return false;
  const roleName = user.employment?.role && typeof user.employment.role === 'object'
    ? user.employment.role.name
    : user.employment?.role;

  if (roleName && String(roleName).toLowerCase() === 'super admin') {
    return false;
  }

  return Boolean(
    user.isAdmin &&
    Array.isArray(user.allowedLocations) &&
    user.allowedLocations.length > 0 &&
    !user.allowedLocations.includes('all') &&
    !user.allowedLocations.includes('*')
  );
};

const salaryConfigService = {
  getConfigs: async ({ page, limit, filters, currentUser }) => {
    const query = {};
    if (filters.isActive !== undefined) query.isActive = filters.isActive;
    if (filters.employeeId) query.employeeId = filters.employeeId;
    if (filters.employeeIds && filters.employeeIds.length > 0) {
      query.employeeId = { $in: filters.employeeIds };
    }

    let locationCondition = null;
    if (isLocationRestricted(currentUser)) {
      const allowed = currentUser.allowedLocations.filter(Boolean);
      if (filters.location && filters.location !== 'all') {
        const reqLoc = String(filters.location).trim().toLowerCase();
        const matched = allowed.find((al) => al.trim().toLowerCase() === reqLoc);
        if (matched) {
          locationCondition = { $regex: `^${escapeRegex(matched.trim())}$`, $options: 'i' };
        } else {
          locationCondition = { $in: allowed.map((al) => new RegExp(`^${escapeRegex(al.trim())}$`, 'i')) };
        }
      } else {
        locationCondition = { $in: allowed.map((al) => new RegExp(`^${escapeRegex(al.trim())}$`, 'i')) };
      }
    } else if (filters.location && filters.location !== 'all') {
      locationCondition = { $regex: `^${escapeRegex(String(filters.location).trim())}$`, $options: 'i' };
    }

    if (locationCondition) {
      const matchedUsers = await User.find({ 'employment.location': locationCondition }).select('_id').lean();
      const matchedIds = matchedUsers.map((u) => u._id);
      const matchedSet = new Set(matchedIds.map((id) => String(id)));

      if (query.employeeId && query.employeeId.$in) {
        const filteredIds = query.employeeId.$in.filter((id) => matchedSet.has(String(id)));
        if (filteredIds.length === 0) return { configs: [], total: 0 };
        query.employeeId = { $in: filteredIds };
      } else if (query.employeeId) {
        if (!matchedSet.has(String(query.employeeId))) return { configs: [], total: 0 };
      } else {
        if (matchedIds.length === 0) return { configs: [], total: 0 };
        query.employeeId = { $in: matchedIds };
      }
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
