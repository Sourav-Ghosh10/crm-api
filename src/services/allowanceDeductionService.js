const AllowanceDeductionMaster = require('../models/AllowanceDeductionMaster');
const { NotFoundError, ConflictError, BadRequestError } = require('../utils/errors');
const logger = require('../utils/logger');

const allowanceDeductionService = {
  getMasters: async ({ page, limit, filters }) => {
    const query = {};
    if (filters.isActive !== undefined) query.isActive = filters.isActive;
    if (filters.type) query.type = filters.type;
    if (filters.search) {
      query.$or = [
        { name: new RegExp(filters.search, 'i') },
        { code: new RegExp(filters.search, 'i') }
      ];
    }

    const [masters, total] = await Promise.all([
      AllowanceDeductionMaster.find(query)
        .sort({ displayOrder: 1, name: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AllowanceDeductionMaster.countDocuments(query),
    ]);

    return { masters, total };
  },

  getMasterById: async (id) => {
    const master = await AllowanceDeductionMaster.findById(id).lean();
    if (!master) {
      throw new NotFoundError('Allowance/Deduction master not found');
    }
    return master;
  },

  createMaster: async (data) => {
    const existing = await AllowanceDeductionMaster.findOne({ code: data.code.toUpperCase() });
    if (existing) {
      throw new ConflictError('Master with this code already exists');
    }

    const effectiveFrom = data.effectiveFrom ? new Date(data.effectiveFrom) : new Date();
    const initialRevision = {
      effectiveFrom,
      calculationType: data.calculationType || 'FIXED',
      value: data.value ?? 0,
      percentageOf: data.percentageOf || 'CTC',
      slabs: data.slabs || [],
      isBalancing: Boolean(data.isBalancing),
      isTaxable: Boolean(data.isTaxable),
      netPayDeductionMode: data.netPayDeductionMode || 'FULL',
    };

    const master = await AllowanceDeductionMaster.create({
      ...data,
      effectiveFrom,
      revisions: [initialRevision],
    });
    logger.info(`Allowance/Deduction master created: ${master.name} (${master.code})`);
    return master;
  },

  updateMaster: async (id, data) => {
    const existing = await AllowanceDeductionMaster.findById(id);
    if (!existing) {
      throw new NotFoundError('Allowance/Deduction master not found');
    }

    const { saveAsRevision, effectiveFrom, ...rest } = data;
    const newEffDate = effectiveFrom ? new Date(effectiveFrom) : (existing.effectiveFrom || new Date());

    // Ensure baseline revision exists for legacy records
    if (!existing.revisions || existing.revisions.length === 0) {
      existing.revisions = [
        {
          effectiveFrom: existing.effectiveFrom || existing.createdAt || new Date('2020-01-01T00:00:00.000Z'),
          calculationType: existing.calculationType,
          value: existing.value,
          percentageOf: existing.percentageOf,
          slabs: existing.slabs || [],
          isBalancing: existing.isBalancing,
          isTaxable: existing.isTaxable,
          netPayDeductionMode: existing.netPayDeductionMode || 'FULL',
        },
      ];
    }

    if (saveAsRevision) {
      const sortedRevs = [...existing.revisions].sort(
        (a, b) => new Date(b.effectiveFrom).getTime() - new Date(a.effectiveFrom).getTime()
      );
      const latestRev = sortedRevs[0];
      if (latestRev && effectiveFrom) {
        const newDay = newEffDate.toISOString().slice(0, 10);
        const prevDay = new Date(latestRev.effectiveFrom).toISOString().slice(0, 10);
        if (newDay <= prevDay) {
          throw new BadRequestError(
            `New revision Effective From date (${newDay}) must be after the previous effective date (${prevDay}).`
          );
        }
      }

      existing.revisions.push({
        effectiveFrom: newEffDate,
        calculationType: rest.calculationType ?? existing.calculationType,
        value: rest.value ?? existing.value,
        percentageOf: rest.percentageOf ?? existing.percentageOf,
        slabs: rest.slabs ?? existing.slabs,
        isBalancing: rest.isBalancing ?? existing.isBalancing,
        isTaxable: rest.isTaxable ?? existing.isTaxable,
        netPayDeductionMode: rest.netPayDeductionMode ?? existing.netPayDeductionMode ?? 'FULL',
      });
    } else if (existing.revisions.length > 0) {
      // Update the latest/current revision in place
      const sortedIdx = existing.revisions
        .map((r, idx) => ({ idx, t: new Date(r.effectiveFrom).getTime() }))
        .sort((a, b) => b.t - a.t)[0].idx;
      const targetRev = existing.revisions[sortedIdx];
      if (effectiveFrom) targetRev.effectiveFrom = newEffDate;
      if (rest.calculationType !== undefined) targetRev.calculationType = rest.calculationType;
      if (rest.value !== undefined) targetRev.value = rest.value;
      if (rest.percentageOf !== undefined) targetRev.percentageOf = rest.percentageOf;
      if (rest.slabs !== undefined) targetRev.slabs = rest.slabs;
      if (rest.isBalancing !== undefined) targetRev.isBalancing = rest.isBalancing;
      if (rest.isTaxable !== undefined) targetRev.isTaxable = rest.isTaxable;
      if (rest.netPayDeductionMode !== undefined) targetRev.netPayDeductionMode = rest.netPayDeductionMode;
    }

    // Sort revisions newest first
    existing.revisions.sort((a, b) => new Date(b.effectiveFrom).getTime() - new Date(a.effectiveFrom).getTime());

    // Top-level rule reflects the currently effective revision (<= today), or earliest if all are future
    const todayEnd = new Date();
    todayEnd.setUTCHours(23, 59, 59, 999);
    const activeRev =
      existing.revisions.find((r) => new Date(r.effectiveFrom) <= todayEnd) ||
      existing.revisions[existing.revisions.length - 1];

    if (rest.name !== undefined) existing.name = rest.name;
    if (rest.code !== undefined) existing.code = rest.code;
    if (rest.type !== undefined) existing.type = rest.type;
    if (rest.isActive !== undefined) existing.isActive = rest.isActive;
    if (rest.displayOrder !== undefined) existing.displayOrder = rest.displayOrder;

    if (activeRev) {
      existing.effectiveFrom = activeRev.effectiveFrom;
      existing.calculationType = activeRev.calculationType;
      existing.value = activeRev.value;
      existing.percentageOf = activeRev.percentageOf;
      existing.slabs = activeRev.slabs;
      existing.isBalancing = activeRev.isBalancing;
      existing.isTaxable = activeRev.isTaxable;
      existing.netPayDeductionMode = activeRev.netPayDeductionMode || 'FULL';
    }

    await existing.save();
    logger.info(`Allowance/Deduction master updated: ${existing.name}`);
    return existing;
  },

  toggleStatus: async (id, isActive) => {
    const master = await AllowanceDeductionMaster.findByIdAndUpdate(
      id,
      { isActive, updatedAt: new Date() },
      { new: true }
    );

    if (!master) {
      throw new NotFoundError('Allowance/Deduction master not found');
    }

    logger.info(`Allowance/Deduction master status toggled: ${master.name} to ${isActive}`);
    return master;
  },

  deleteMaster: async (id) => {
    const master = await AllowanceDeductionMaster.findByIdAndDelete(id);
    if (!master) {
      throw new NotFoundError('Allowance/Deduction master not found');
    }
    logger.info(`Allowance/Deduction master deleted: ${master.name}`);
    return master;
  }
};

module.exports = allowanceDeductionService;
