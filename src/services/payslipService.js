const Payslip = require('../models/Payslip');
const SalaryConfig = require('../models/SalaryConfig');
const AllowanceDeductionMaster = require('../models/AllowanceDeductionMaster');
const User = require('../models/User');
const emailService = require('./emailService');
const { generatePayslipPDF } = require('../utils/pdfGenerator');
const { NotFoundError, ConflictError } = require('../utils/errors');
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

const hasNumericOverride = (val) => val !== null && val !== undefined && val !== '' && !isNaN(Number(val));

const isBasicComponent = (master) => {
  const code = String(master?.code || '').trim().toUpperCase();
  const name = String(master?.name || '').trim().toLowerCase();
  return code === 'BASIC' || name === 'basic' || name === 'basic salary';
};

const resolveMasterForDate = (master, targetDate) => {
  if (!master || !Array.isArray(master.revisions) || master.revisions.length === 0 || !targetDate) {
    return master;
  }
  const masterObj = master.toObject ? master.toObject() : { ...master };
  const targetMs = new Date(targetDate).getTime();
  const matched = [...masterObj.revisions]
    .filter((r) => new Date(r.effectiveFrom).getTime() <= targetMs)
    .sort((a, b) => new Date(b.effectiveFrom).getTime() - new Date(a.effectiveFrom).getTime())[0];

  if (!matched) {
    return masterObj;
  }

  return {
    ...masterObj,
    calculationType: matched.calculationType,
    value: matched.value,
    percentageOf: matched.percentageOf,
    slabs: matched.slabs,
    isBalancing: matched.isBalancing,
    isTaxable: matched.isTaxable,
    netPayDeductionMode: matched.netPayDeductionMode || masterObj.netPayDeductionMode || 'FULL',
    effectiveFrom: matched.effectiveFrom,
  };
};

const resolveSalaryConfigMastersForDate = (salaryConfig, targetDate) => {
  if (!salaryConfig) return salaryConfig;
  const cfg = salaryConfig.toObject ? salaryConfig.toObject() : { ...salaryConfig };
  cfg.items = (cfg.items || []).map((item) => ({
    ...item,
    masterId: resolveMasterForDate(item.masterId, targetDate),
  }));
  return cfg;
};

const enrichPayslipsWithDeductionModes = async (payslips) => {
  const list = Array.isArray(payslips) ? payslips : [payslips];
  const missingMasterIds = new Set();

  for (const ps of list) {
    for (const item of ps?.items || []) {
      if (item.type === 'DEDUCTION' && !item.netPayDeductionMode && item.masterId) {
        missingMasterIds.add(String(item.masterId));
      }
    }
  }

  if (missingMasterIds.size === 0) return payslips;

  const masters = await AllowanceDeductionMaster.find({
    _id: { $in: Array.from(missingMasterIds) },
  }).lean();
  const masterMap = new Map(masters.map((m) => [String(m._id), m]));

  for (const ps of list) {
    if (!ps?.items) continue;
    const periodEnd = ps.year && ps.month
      ? new Date(Date.UTC(Number(ps.year), Number(ps.month), 0, 23, 59, 59, 999))
      : null;

    ps.items = ps.items.map((item) => {
      if (item.type !== 'DEDUCTION' || item.netPayDeductionMode || !item.masterId) {
        return item;
      }
      const rawMaster = masterMap.get(String(item.masterId));
      if (!rawMaster) return item;
      const resolvedMaster = resolveMasterForDate(rawMaster, periodEnd);
      const mode = resolvedMaster.netPayDeductionMode || 'FULL';
      const rounded = Math.round(Number(item.amount || 0));
      return {
        ...item,
        netPayDeductionMode: mode,
        netDeductionAmount: mode === 'HALF' ? Math.round(rounded / 2) : rounded,
      };
    });
  }

  return payslips;
};

const calculatePayslipComponents = (salaryConfig, totalDays, daysWorked, manualOverrides = {}, additionalEarnings = [], _skipConfigDelta = false) => {
  const items = [];
  let grossEarnings = 0;
  let totalDeductions = 0;
  let netPayDeductions = 0;
  let basicComponentValue = 0;

  const baseAmount = Number(salaryConfig.monthlyCTC || salaryConfig.basicSalary || 0);
  const safeTotalDays = Number(totalDays) || 30;
  const safeDaysWorked = Number(daysWorked) || 0;
  const prorationRatio = safeDaysWorked / safeTotalDays;

  const adjustedCTC = baseAmount * prorationRatio;
  const activeItems = (salaryConfig.items || []).filter((item) => item.isActive && item.masterId);

  // Track which masterIds have already been calculated
  const resolvedIds = new Set();
  const orderMap = new Map();
  activeItems.forEach((item, idx) => {
    const mId = String(item.masterId._id);
    orderMap.set(mId, item.masterId.displayOrder ?? idx);
  });

  const recordItem = (master, rawFinalAmount, isManualOverride) => {
    let finalAmount = rawFinalAmount;
    let overridden = isManualOverride;

    const mId = String(master._id);
    const hasPayslipOverride = hasNumericOverride(manualOverrides[mId]);
    if (hasPayslipOverride) {
      finalAmount = Number(manualOverrides[mId]);
      overridden = true;
    }

    const rounded = Math.round(finalAmount);
    const deductionMode = master.type === 'DEDUCTION' ? (master.netPayDeductionMode || 'FULL') : undefined;
    const netDeductionAmount =
      master.type === 'DEDUCTION'
        ? (deductionMode === 'HALF' ? Math.round(rounded / 2) : rounded)
        : undefined;

    items.push({
      masterId: master._id,
      name: master.name,
      code: master.code,
      type: master.type,
      amount: rounded,
      isManualOverride: overridden,
      ...(deductionMode ? { netPayDeductionMode: deductionMode, netDeductionAmount } : {}),
    });

    if (master.type === 'ALLOWANCE') grossEarnings += rounded;
    else {
      totalDeductions += rounded;
      netPayDeductions += netDeductionAmount;
    }

    resolvedIds.add(mId);
  };

  // Pass 1: Explicit Override Values (₹), FIXED components, PERCENTAGE of CTC, and Basic Salary
  // Basic Salary MUST be resolved in Pass 1 so BASIC-dependent components in Pass 2 always have the right base.
  for (const item of activeItems) {
    const master = item.masterId;
    const mId = String(master._id);
    const hasOverride = hasNumericOverride(item.overrideValue);

    if (hasOverride) {
      const monthlyAmount = Number(item.overrideValue);
      if (isBasicComponent(master)) {
        basicComponentValue = monthlyAmount;
      }
      recordItem(master, monthlyAmount * prorationRatio, true);
      continue;
    }

    if (master.isBalancing) continue;

    const isBasic = isBasicComponent(master);
    const isFixed = master.calculationType === 'FIXED';
    const isPctOfCtc = master.calculationType === 'PERCENTAGE' && (!master.percentageOf || master.percentageOf === 'CTC');

    if (isBasic || isFixed || isPctOfCtc) {
      let monthlyAmount = Number(master.value || 0);
      if (master.calculationType === 'PERCENTAGE') {
        monthlyAmount = (baseAmount * monthlyAmount) / 100;
      }

      if (isBasic) {
        basicComponentValue = monthlyAmount;
      }

      recordItem(master, monthlyAmount * prorationRatio, false);
    }
  }

  // Pass 2: Un-overridden components calculated as PERCENTAGE of BASIC
  for (const item of activeItems) {
    const master = item.masterId;
    const mId = String(master._id);
    if (resolvedIds.has(mId) || master.isBalancing) continue;

    if (master.calculationType === 'PERCENTAGE' && master.percentageOf === 'BASIC') {
      const monthlyAmount = (basicComponentValue * Number(master.value || 0)) / 100;
      recordItem(master, monthlyAmount * prorationRatio, false);
    }
  }

  // Pass 3: Un-overridden Balancing Components (CTC Remainder)
  for (const item of activeItems) {
    const master = item.masterId;
    const mId = String(master._id);
    if (resolvedIds.has(mId) || !master.isBalancing) continue;

    const balancingAmount = Math.max(0, adjustedCTC - grossEarnings);
    recordItem(master, balancingAmount, false);
  }

  // Pass 4: Un-overridden components based on GROSS (finalized earnings) and SLAB
  for (const item of activeItems) {
    const master = item.masterId;
    const mId = String(master._id);
    if (resolvedIds.has(mId)) continue;

    if (master.calculationType === 'PERCENTAGE' && master.percentageOf === 'GROSS') {
      const amount = (grossEarnings * Number(master.value || 0)) / 100;
      recordItem(master, amount, false);
    } else if (master.calculationType === 'SLAB') {
      const baseForSlab =
        master.percentageOf === 'BASIC'
          ? basicComponentValue * prorationRatio
          : master.percentageOf === 'GROSS'
            ? grossEarnings
            : adjustedCTC;

      const slab = (master.slabs || []).find(
        (s) => baseForSlab >= s.minAmount && (!s.maxAmount || baseForSlab <= s.maxAmount)
      );

      const amount = slab ? Number(slab.fixedAmount || 0) : 0;
      recordItem(master, amount, false);
    }
  }

  // Keep items in their displayOrder / config order
  items.sort((a, b) => {
    const orderA = orderMap.get(String(a.masterId)) ?? 9999;
    const orderB = orderMap.get(String(b.masterId)) ?? 9999;
    return orderA - orderB;
  });

  // Pass 5: Additional Custom Earnings (like Stacks, Incentives)
  let additionalEarningsTotal = 0;
  for (const extra of additionalEarnings) {
    if (!extra.name || !extra.amount) continue;
    const rounded = Math.round(Number(extra.amount));
    items.push({
      masterId: null,
      name: extra.name,
      code: extra.code || 'CUSTOM',
      type: 'ALLOWANCE',
      amount: rounded,
      isManualOverride: true,
    });
    grossEarnings += rounded;
    additionalEarningsTotal += rounded;
  }

  // Net Pay = (Prorated Monthly CTC + Earning Overrides Delta + Additional Earnings) - Total Deductions
  // (Falls back to grossEarnings - totalDeductions only if monthlyCTC is not set)
  const roundedAdjustedCTC = Math.round(adjustedCTC);
  let earningDelta = 0;
  if (!_skipConfigDelta && roundedAdjustedCTC > 0) {
    const hasAnyAllowanceOverride = activeItems.some(
      (item) =>
        item.masterId?.type === 'ALLOWANCE' &&
        (hasNumericOverride(item.overrideValue) || hasNumericOverride(manualOverrides[String(item.masterId._id)]))
    );
    if (hasAnyAllowanceOverride) {
      const baseline = calculatePayslipComponents(
        {
          ...salaryConfig,
          items: (salaryConfig.items || []).map((i) => ({ ...i, overrideValue: null })),
        },
        totalDays,
        daysWorked,
        {},
        [],
        true
      );
      earningDelta = (grossEarnings - additionalEarningsTotal) - baseline.grossEarnings;
    }
  }
  const netPayBase = roundedAdjustedCTC > 0
    ? roundedAdjustedCTC + earningDelta + additionalEarningsTotal
    : grossEarnings;
  const netPay = Math.round(netPayBase - netPayDeductions);

  return {
    items,
    grossEarnings: Math.round(grossEarnings),
    totalDeductions: Math.round(totalDeductions),
    netPay,
    adjustedCTC: roundedAdjustedCTC,
  };
};

const payslipService = {
  getPayslips: async ({ page, limit, filters, currentUser }) => {
    const query = {};
    if (filters.employeeId) query.employeeId = filters.employeeId;
    if (filters.month) query.month = filters.month;
    if (filters.year) query.year = filters.year;
    if (filters.status && filters.excludeStatus && filters.status === filters.excludeStatus) {
      return { payslips: [], total: 0 };
    }
    if (filters.status) query.status = filters.status;
    else if (filters.excludeStatus) query.status = { $ne: filters.excludeStatus };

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
      const matchedUserIds = matchedUsers.map((u) => u._id);
      if (query.employeeId) {
        const requestedIdStr = String(query.employeeId);
        const isMatched = matchedUserIds.some((id) => String(id) === requestedIdStr);
        if (!isMatched) {
          return { payslips: [], total: 0 };
        }
      } else {
        if (matchedUserIds.length === 0) {
          return { payslips: [], total: 0 };
        }
        query.employeeId = { $in: matchedUserIds };
      }
    }

    const [payslips, total] = await Promise.all([
      Payslip.find(query)
        .populate('employeeId', 'employeeId personalInfo employment')
        .populate('salaryConfigId', 'bankName bankAccountNo')
        .sort({ year: -1, month: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Payslip.countDocuments(query),
    ]);

    await enrichPayslipsWithDeductionModes(payslips);

    return { payslips, total };
  },

  getPayslipById: async (id) => {
    const payslip = await Payslip.findById(id)
      .populate('employeeId', 'employeeId personalInfo employment')
      .populate('salaryConfigId')
      .lean();
    if (!payslip) {
      throw new NotFoundError('Payslip not found');
    }
    await enrichPayslipsWithDeductionModes(payslip);
    return payslip;
  },

  previewPayslip: async (data) => {
    const { employeeId, month, year, daysWorked, totalDays, manualOverrides, additionalEarnings } = data;
    const periodEnd = new Date(Date.UTC(Number(year), Number(month), 0, 23, 59, 59, 999));

    const salaryConfig = await SalaryConfig.findOne({ 
      employeeId, 
      effectiveFrom: { $lte: periodEnd }
    })
      .sort({ effectiveFrom: -1, createdAt: -1 })
      .populate('items.masterId');

    if (!salaryConfig) {
      throw new NotFoundError('No active salary configuration found for this employee');
    }

    const resolvedConfig = resolveSalaryConfigMastersForDate(salaryConfig, periodEnd);
    return calculatePayslipComponents(resolvedConfig, totalDays, daysWorked, manualOverrides, additionalEarnings);
  },

  generatePayslip: async (data) => {
    const { employeeId, month, year, daysWorked, totalDays, lopDays, manualOverrides, additionalEarnings } = data;

    // Check if payslip already exists
    const existing = await Payslip.findOne({ employeeId, month, year });
    if (existing) {
      throw new ConflictError('Payslip already exists for this month and year');
    }

    // Resolve the salary config effective for this month/year (supports historical & scheduled future revisions)
    const periodEnd = new Date(Date.UTC(Number(year), Number(month), 0, 23, 59, 59, 999));
    const salaryConfig = await SalaryConfig.findOne({ 
      employeeId, 
      effectiveFrom: { $lte: periodEnd }
    })
      .sort({ effectiveFrom: -1, createdAt: -1 })
      .populate('items.masterId');

    if (!salaryConfig) {
      throw new NotFoundError('No active salary configuration found for this employee');
    }

    const resolvedConfig = resolveSalaryConfigMastersForDate(salaryConfig, periodEnd);
    const { items, grossEarnings, totalDeductions, netPay, adjustedCTC } = calculatePayslipComponents(resolvedConfig, totalDays, daysWorked, manualOverrides, additionalEarnings);

    const payslip = await Payslip.create({
      employeeId,
      salaryConfigId: salaryConfig._id,
      month,
      year,
      monthlyCTC: Math.round(adjustedCTC * 100) / 100,
      items,
      grossEarnings: Math.round(grossEarnings * 100) / 100,
      totalDeductions: Math.round(totalDeductions * 100) / 100,
      netPay: Math.round(netPay * 100) / 100,
      totalDays,
      daysWorked,
      lopDays,
      status: 'DRAFT',
      generatedBy: data.requestedBy
    });

    logger.info(`Payslip generated for employee: ${employeeId}, Month: ${month}, Year: ${year}`);
    return payslip;
  },

  updatePayslipStatus: async (id, status, finalizedBy) => {
    const updateData = { status, updatedAt: new Date() };
    if (status === 'FINALIZED') {
      updateData.finalizedBy = finalizedBy;
      updateData.finalizedAt = new Date();
    }

    const payslip = await Payslip.findByIdAndUpdate(id, updateData, { new: true });
    if (!payslip) {
      throw new NotFoundError('Payslip not found');
    }

    logger.info(`Payslip status updated: ${id} to ${status}`);
    return payslip;
  },

  updatePayslip: async (id, data) => {
    const existing = await Payslip.findById(id).lean();
    if (!existing) {
      throw new NotFoundError('Payslip not found');
    }

    await enrichPayslipsWithDeductionModes(existing);
    const existingModeByKey = new Map();
    for (const item of existing.items || []) {
      const key = item.masterId ? String(item.masterId) : `${item.type}:${item.code}:${item.name}`;
      if (item.netPayDeductionMode) {
        existingModeByKey.set(key, item.netPayDeductionMode);
      }
    }

    let grossEarnings = 0;
    let totalDeductions = 0;
    let netPayDeductions = 0;

    const updatedItems = (data.items || []).map((item) => {
      const rounded = Math.round(Number(item.amount || 0));
      const key = item.masterId ? String(item.masterId) : `${item.type}:${item.code}:${item.name}`;
      if (item.type === 'ALLOWANCE') {
        grossEarnings += rounded;
        return {
          masterId: item.masterId || null,
          name: item.name,
          code: item.code,
          type: 'ALLOWANCE',
          amount: rounded,
          isManualOverride: item.isManualOverride !== undefined ? Boolean(item.isManualOverride) : true,
        };
      }

      const mode = item.netPayDeductionMode || existingModeByKey.get(key) || 'FULL';
      const netDeductionAmount = mode === 'HALF' ? Math.round(rounded / 2) : rounded;
      totalDeductions += rounded;
      netPayDeductions += netDeductionAmount;

      return {
        masterId: item.masterId || null,
        name: item.name,
        code: item.code,
        type: 'DEDUCTION',
        amount: rounded,
        netPayDeductionMode: mode,
        netDeductionAmount,
        isManualOverride: item.isManualOverride !== undefined ? Boolean(item.isManualOverride) : true,
      };
    });

    const netPay = Math.max(0, Math.round(grossEarnings - netPayDeductions));

    const updatePayload = {
      items: updatedItems,
      grossEarnings: Math.round(grossEarnings * 100) / 100,
      totalDeductions: Math.round(totalDeductions * 100) / 100,
      netPay,
      isManual: true,
      updatedAt: new Date(),
    };

    if (data.totalDays !== undefined) updatePayload.totalDays = data.totalDays;
    if (data.daysWorked !== undefined) updatePayload.daysWorked = data.daysWorked;
    if (data.lopDays !== undefined) updatePayload.lopDays = data.lopDays;

    const updated = await Payslip.findByIdAndUpdate(id, updatePayload, { new: true })
      .populate('employeeId', 'employeeId personalInfo employment')
      .populate('salaryConfigId')
      .lean();

    await enrichPayslipsWithDeductionModes(updated);
    logger.info(`Payslip updated: ${id}`);
    return updated;
  },

  deletePayslip: async (id) => {
    const payslip = await Payslip.findByIdAndDelete(id);
    if (!payslip) {
      throw new NotFoundError('Payslip not found');
    }
    logger.info(`Payslip deleted: ${id}`);
    return payslip;
  },

  sendPayslipEmail: async (id) => {
    const payslip = await Payslip.findById(id).populate('employeeId').lean();
    if (!payslip) {
      throw new NotFoundError('Payslip not found');
    }

    const user = payslip.employeeId;
    if (!user || !user.personalInfo?.email) {
      throw new ConflictError('Employee email not found');
    }

    await enrichPayslipsWithDeductionModes(payslip);

    let pdfBuffer = null;
    try {
      pdfBuffer = await generatePayslipPDF(payslip, user);
    } catch (pdfError) {
      logger.error('PDF generation failed:', pdfError);
      // We continue without PDF if generation fails, or we could throw error
    }

    const success = await emailService.sendPayslipEmail(user, payslip, pdfBuffer);
    if (!success) {
      throw new Error('Failed to send payslip email');
    }

    return true;
  },

  generatePayslipPdfBuffer: async (id) => {
    const payslip = await Payslip.findById(id)
      .populate('employeeId')
      .populate('salaryConfigId')
      .lean();
    if (!payslip) {
      throw new NotFoundError('Payslip not found');
    }

    await enrichPayslipsWithDeductionModes(payslip);

    const user = payslip.employeeId || {};
    let officeLocation = null;
    if (user?.employment?.location) {
      const OfficeLocation = require('../models/OfficeLocation');
      officeLocation = await OfficeLocation.findOne({ name: user.employment.location }).lean();
    }

    const pdfBuffer = await generatePayslipPDF(payslip, user, officeLocation);
    return { pdfBuffer, payslip, user };
  },

  calculatePayslipComponents,
  resolveSalaryConfigMastersForDate,
};

module.exports = payslipService;
