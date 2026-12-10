const mongoose = require('mongoose');
const User = require('../models/User');
const UserDocument = require('../models/UserDocument');

const canManageUserDocuments = (req, targetUserId) => {
  if (!req.user) return false;
  if (req.user.isAdmin) return true;
  if (String(req.user._id) === String(targetUserId)) return true;
  const modules = req.user.permissions?.modules || [];
  if (modules.includes('employees') || modules.includes('users') || modules.includes('hr')) {
    return true;
  }
  return false;
};

const userDocumentController = {
  listDocuments: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!canManageUserDocuments(req, id)) {
        return res.status(403).json({
          success: false,
          message: 'You are not authorized to view documents for this user.',
        });
      }

      const documents = await UserDocument.find({ userId: id })
        .select('-fileData')
        .populate('uploadedBy', 'personalInfo.firstName personalInfo.lastName employeeId')
        .sort({ createdAt: -1 })
        .lean();

      res.status(200).json({
        success: true,
        data: documents,
      });
    } catch (error) {
      next(error);
    }
  },

  uploadDocument: async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!canManageUserDocuments(req, id)) {
        return res.status(403).json({
          success: false,
          message: 'You are not authorized to upload documents for this user.',
        });
      }

      if (!req.file || !req.file.buffer) {
        return res.status(400).json({
          success: false,
          message: 'Please select a document file to upload.',
        });
      }

      const userExists = await User.exists({ _id: id });
      if (!userExists) {
        return res.status(404).json({
          success: false,
          message: 'User not found.',
        });
      }

      const rawTitle = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
      const category = typeof req.body?.category === 'string' && req.body.category.trim()
        ? req.body.category.trim()
        : 'Other';

      const doc = await UserDocument.create({
        userId: id,
        title: rawTitle || req.file.originalname,
        category,
        fileName: req.file.originalname,
        mimeType: req.file.mimetype || 'application/octet-stream',
        fileSize: req.file.size || req.file.buffer.length,
        fileData: req.file.buffer,
        uploadedBy: req.user?._id || null,
      });

      const created = await UserDocument.findById(doc._id)
        .select('-fileData')
        .populate('uploadedBy', 'personalInfo.firstName personalInfo.lastName employeeId')
        .lean();

      res.status(201).json({
        success: true,
        message: 'Document uploaded successfully',
        data: created,
      });
    } catch (error) {
      next(error);
    }
  },

  downloadDocument: async (req, res, next) => {
    try {
      const { id, docId } = req.params;
      if (!canManageUserDocuments(req, id)) {
        return res.status(403).json({
          success: false,
          message: 'You are not authorized to access this document.',
        });
      }

      if (!mongoose.Types.ObjectId.isValid(docId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid document ID.',
        });
      }

      const doc = await UserDocument.findOne({ _id: docId, userId: id })
        .select('+fileData')
        .lean();

      if (!doc || !doc.fileData) {
        return res.status(404).json({
          success: false,
          message: 'Document not found.',
        });
      }

      const buffer = Buffer.isBuffer(doc.fileData)
        ? doc.fileData
        : Buffer.from(doc.fileData.buffer || doc.fileData);

      const isPreview = req.query.preview === '1' || req.query.preview === 'true';
      const safeFileName = (doc.fileName || 'document').replace(/["\r\n]/g, '_');

      res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `${isPreview ? 'inline' : 'attachment'}; filename="${safeFileName}"`
      );
      res.setHeader('Content-Length', buffer.length);
      res.send(buffer);
    } catch (error) {
      next(error);
    }
  },

  deleteDocument: async (req, res, next) => {
    try {
      const { id, docId } = req.params;
      if (!canManageUserDocuments(req, id)) {
        return res.status(403).json({
          success: false,
          message: 'You are not authorized to delete this document.',
        });
      }

      if (!mongoose.Types.ObjectId.isValid(docId)) {
        return res.status(400).json({
          success: false,
          message: 'Invalid document ID.',
        });
      }

      const deleted = await UserDocument.findOneAndDelete({ _id: docId, userId: id });
      if (!deleted) {
        return res.status(404).json({
          success: false,
          message: 'Document not found.',
        });
      }

      res.status(200).json({
        success: true,
        message: 'Document deleted successfully',
      });
    } catch (error) {
      next(error);
    }
  },
};

module.exports = userDocumentController;
