const payslipService = require('../services/payslipService');
const { NotFoundError } = require('../utils/errors');

const isAdminOrHR = (user) => {
  const role = (user?.employment?.role || '').toLowerCase();
  return user?.isAdmin === true || role === 'super admin' || role === 'admin' || role === 'hr';
};

const payslipController = {
  getPayslips: async (req, res, next) => {
    try {
      const page = parseInt(req.query.page, 10) || 1;
      const limit = parseInt(req.query.limit, 10) || 10;
      const excludeStatus = !isAdminOrHR(req.user)
        ? 'DRAFT'
        : req.query.excludeStatus;

      const filters = {
        employeeId: req.query.employeeId,
        month: req.query.month ? parseInt(req.query.month, 10) : undefined,
        year: req.query.year ? parseInt(req.query.year, 10) : undefined,
        status: req.query.status,
        location: req.query.location,
        excludeStatus,
      };

      const result = await payslipService.getPayslips({ page, limit, filters, currentUser: req.user });

      res.status(200).json({
        success: true,
        data: result.payslips,
        pagination: {
          total: result.total,
          page,
          limit,
          pages: Math.ceil(result.total / limit),
        },
      });
    } catch (error) {
      next(error);
    }
  },

  getPayslipById: async (req, res, next) => {
    try {
      const payslip = await payslipService.getPayslipById(req.params.id);
      if (!isAdminOrHR(req.user) && payslip.status === 'DRAFT') {
        throw new NotFoundError('Payslip not found');
      }
      res.status(200).json({
        success: true,
        data: payslip,
      });
    } catch (error) {
      next(error);
    }
  },

  previewPayslip: async (req, res, next) => {
    try {
      const preview = await payslipService.previewPayslip(req.body);
      res.status(200).json({
        success: true,
        data: preview,
      });
    } catch (error) {
      next(error);
    }
  },

  generatePayslip: async (req, res, next) => {
    try {
      const payslip = await payslipService.generatePayslip({
        ...req.body,
        requestedBy: req.user._id // Assuming auth middleware adds user to req
      });
      res.status(201).json({
        success: true,
        message: 'Payslip generated successfully',
        data: payslip,
      });
    } catch (error) {
      next(error);
    }
  },

  updateStatus: async (req, res, next) => {
    try {
      const { status } = req.body;
      const payslip = await payslipService.updatePayslipStatus(
        req.params.id, 
        status, 
        req.user._id
      );
      res.status(200).json({
        success: true,
        message: `Payslip status updated to ${status}`,
        data: payslip,
      });
    } catch (error) {
      next(error);
    }
  },

  updatePayslip: async (req, res, next) => {
    try {
      const payslip = await payslipService.updatePayslip(req.params.id, req.body);
      res.status(200).json({
        success: true,
        message: 'Payslip updated successfully',
        data: payslip,
      });
    } catch (error) {
      next(error);
    }
  },

  deletePayslip: async (req, res, next) => {
    try {
      await payslipService.deletePayslip(req.params.id);
      res.status(200).json({
        success: true,
        message: 'Payslip deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  },

  sendPayslipEmail: async (req, res, next) => {
    try {
      await payslipService.sendPayslipEmail(req.params.id);
      res.status(200).json({
        success: true,
        message: 'Payslip sent to email successfully',
      });
    } catch (error) {
      next(error);
    }
  },

  downloadPayslipPDF: async (req, res, next) => {
    try {
      const { pdfBuffer, payslip, user } = await payslipService.generatePayslipPdfBuffer(req.params.id);
      if (!isAdminOrHR(req.user) && payslip.status === 'DRAFT') {
        throw new NotFoundError('Payslip not found');
      }

      const empName = `${user?.personalInfo?.firstName || 'Employee'}_${user?.personalInfo?.lastName || ''}`
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `Payslip_${empName}_${payslip.month}_${payslip.year}.pdf`;

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(pdfBuffer);
    } catch (error) {
      next(error);
    }
  },
};

module.exports = payslipController;
