const SupportTicket = require('../models/SupportTicket');
const SupportSettings = require('../models/SupportSettings');
const User = require('../models/User');
const catchAsync = require('../utils/catchAsync');
const { NotFoundError, BadRequestError } = require('../utils/errors');
const { SUPPORT_TICKET_STATUS, NOTIFICATION_TYPES } = require('../config/constants');
const notificationService = require('../services/notificationService');

const USER_POPULATE_FIELDS = 'personalInfo.firstName personalInfo.lastName personalInfo.email employment.designation employment.department';

const formatFileAttachments = (req) => {
  const attachments = [];

  // Files uploaded via Multer
  if (req.files && Array.isArray(req.files)) {
    req.files.forEach((file) => {
      attachments.push({
        name: file.originalname,
        url: `/uploads/support/${file.filename}`,
        fileType: file.mimetype,
      });
    });
  }

  // Pre-existing JSON attachments if sent as array or stringified JSON
  if (req.body.attachments) {
    try {
      const parsed = typeof req.body.attachments === 'string' 
        ? JSON.parse(req.body.attachments) 
        : req.body.attachments;

      if (Array.isArray(parsed)) {
        parsed.forEach((att) => {
          if (att && att.url) {
            attachments.push({
              name: att.name || 'Attachment',
              url: att.url,
              fileType: att.fileType || '',
            });
          }
        });
      }
    } catch {
      // ignore JSON parse error
    }
  }

  return attachments;
};

const supportController = {
  // GET /api/support/settings
  getSettings: catchAsync(async (req, res) => {
    let settings = await SupportSettings.findOne().lean();
    if (!settings) {
      settings = await SupportSettings.create({});
    }
    res.status(200).json({
      success: true,
      data: settings,
    });
  }),

  // PATCH /api/support/settings
  updateSettings: catchAsync(async (req, res) => {
    const settings = await SupportSettings.findOneAndUpdate(
      {},
      { $set: req.body },
      { new: true, upsert: true }
    );
    res.status(200).json({
      success: true,
      message: 'Support settings updated successfully',
      data: settings,
    });
  }),

  // POST /api/support/create
  createTicket: catchAsync(async (req, res) => {
    const { subject, message, priority, category, source, userType, isUrgent } = req.body;
    const attachments = formatFileAttachments(req);
    const userId = req.user._id;

    // Detect user role
    const senderRole = req.user.employment?.role === 'admin' ? 'admin' : (userType || 'employee');

    const ticket = new SupportTicket({
      subject,
      message,
      priority: priority || 'medium',
      category: category || 'general',
      source: source || 'employee-portal',
      userType: senderRole,
      isUrgent: isUrgent === true || isUrgent === 'true',
      attachments,
      createdBy: userId,
      status: SUPPORT_TICKET_STATUS.OPEN,
      messages: [
        {
          senderId: userId,
          senderType: senderRole,
          text: message,
          attachments,
          createdAt: new Date(),
        },
      ],
    });

    await ticket.save();

    const populatedTicket = await SupportTicket.findById(ticket._id)
      .populate('createdBy', USER_POPULATE_FIELDS)
      .populate('assignedTo', USER_POPULATE_FIELDS)
      .populate('messages.senderId', 'personalInfo.firstName personalInfo.lastName personalInfo.email')
      .lean();

    // Notify admins about new ticket
    try {
      const admins = await User.find({ 'employment.role': 'admin', isActive: true }).select('_id').lean();
      for (const admin of admins) {
        if (admin._id.toString() !== userId.toString()) {
          await notificationService.createNotification({
            recipientId: admin._id,
            type: NOTIFICATION_TYPES.TICKET_CREATED || 'system',
            title: `New Ticket: ${ticket.ticketNumber || 'Support'}`,
            message: `${req.user.personalInfo?.firstName || 'User'} created a ticket: "${subject}"`,
            relatedEntity: { entityType: 'SupportTicket', entityId: ticket._id },
            actionUrl: `/support/tickets`,
            priority: ticket.priority === 'urgent' ? 'high' : 'medium',
          });
        }
      }
    } catch (notifErr) {
      // Don't fail ticket creation on notification error
    }

    res.status(201).json({
      success: true,
      message: 'Ticket created successfully',
      data: populatedTicket,
    });
  }),

  // GET /api/support/my-tickets (Employee view)
  getMyTickets: catchAsync(async (req, res) => {
    const userId = req.user._id;
    const { status, search } = req.query;

    const query = { createdBy: userId };
    if (status && status !== 'all') {
      query.status = status;
    }
    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), 'i');
      query.$or = [
        { subject: searchRegex },
        { ticketNumber: searchRegex },
        { message: searchRegex },
      ];
    }

    const tickets = await SupportTicket.find(query)
      .sort({ updatedAt: -1 })
      .populate('createdBy', USER_POPULATE_FIELDS)
      .populate('assignedTo', USER_POPULATE_FIELDS)
      .populate('messages.senderId', 'personalInfo.firstName personalInfo.lastName personalInfo.email')
      .lean();

    res.status(200).json({
      success: true,
      data: tickets,
    });
  }),

  // GET /api/support/all (Admin view)
  getAllTickets: catchAsync(async (req, res) => {
    const { status, priority, source, search, lastFetch, page = 1, limit = 50 } = req.query;

    const query = {};
    if (status && status !== 'all') query.status = status;
    if (priority && priority !== 'all') query.priority = priority;
    if (source && source !== 'all') {
      const normalizedWithHyphen = source.replace(/_/g, '-');
      const normalizedWithUnderscore = source.replace(/-/g, '_');
      query.source = { $in: [source, normalizedWithHyphen, normalizedWithUnderscore] };
    }
    if (lastFetch) {
      query.updatedAt = { $gt: new Date(lastFetch) };
    }

    if (search && search.trim()) {
      const searchRegex = new RegExp(search.trim(), 'i');
      query.$or = [
        { subject: searchRegex },
        { ticketNumber: searchRegex },
        { message: searchRegex },
      ];
    }

    const skip = (parseInt(page, 10) - 1) * parseInt(limit, 10);
    const [tickets, total] = await Promise.all([
      SupportTicket.find(query)
        .sort({ updatedAt: -1 })
        .skip(skip)
        .limit(parseInt(limit, 10))
        .populate('createdBy', USER_POPULATE_FIELDS)
        .populate('assignedTo', USER_POPULATE_FIELDS)
        .populate('messages.senderId', 'personalInfo.firstName personalInfo.lastName personalInfo.email')
        .lean(),
      SupportTicket.countDocuments(query),
    ]);

    res.status(200).json({
      success: true,
      data: {
        tickets,
        pagination: {
          total,
          page: parseInt(page, 10),
          limit: parseInt(limit, 10),
          pages: Math.ceil(total / parseInt(limit, 10)) || 1,
        },
      },
    });
  }),

  // GET /api/support/:id
  getTicketById: catchAsync(async (req, res) => {
    const { id } = req.params;
    const ticket = await SupportTicket.findById(id)
      .populate('createdBy', USER_POPULATE_FIELDS)
      .populate('assignedTo', USER_POPULATE_FIELDS)
      .populate('messages.senderId', 'personalInfo.firstName personalInfo.lastName personalInfo.email')
      .lean();

    if (!ticket) {
      throw new NotFoundError('Ticket not found');
    }

    // Authorization: User must be creator or admin/hr
    const isCreator = ticket.createdBy?._id?.toString() === req.user._id.toString();
    const isAdmin = ['admin', 'hr'].includes(req.user.employment?.role);
    if (!isCreator && !isAdmin) {
      throw new BadRequestError('Access denied: You do not have permission to view this ticket');
    }

    res.status(200).json({
      success: true,
      data: ticket,
    });
  }),

  // POST /api/support/:id/reply
  replyToTicket: catchAsync(async (req, res) => {
    const { id } = req.params;
    const { text, senderType } = req.body;

    if (!text || !text.trim()) {
      throw new BadRequestError('Reply message cannot be empty');
    }

    const ticket = await SupportTicket.findById(id);
    if (!ticket) {
      throw new NotFoundError('Ticket not found');
    }

    const attachments = formatFileAttachments(req);
    const userId = req.user._id;
    const isAdmin = ['admin', 'hr'].includes(req.user.employment?.role);
    const resolvedSenderType = senderType || (isAdmin ? 'admin' : 'employee');

    ticket.messages.push({
      senderId: userId,
      senderType: resolvedSenderType,
      text: text.trim(),
      attachments,
      createdAt: new Date(),
    });

    // Auto update status if resolved or open
    if (resolvedSenderType === 'employee') {
      if ([SUPPORT_TICKET_STATUS.RESOLVED, SUPPORT_TICKET_STATUS.CLOSED].includes(ticket.status)) {
        ticket.status = SUPPORT_TICKET_STATUS.IN_PROGRESS;
      }
    } else if (isAdmin && ticket.status === SUPPORT_TICKET_STATUS.OPEN) {
      ticket.status = SUPPORT_TICKET_STATUS.IN_PROGRESS;
    }

    await ticket.save();

    const updated = await SupportTicket.findById(id)
      .populate('createdBy', USER_POPULATE_FIELDS)
      .populate('assignedTo', USER_POPULATE_FIELDS)
      .populate('messages.senderId', 'personalInfo.firstName personalInfo.lastName personalInfo.email')
      .lean();

    // Send notification to recipient
    try {
      const isReplierCreator = ticket.createdBy.toString() === userId.toString();
      const notifyUserId = isReplierCreator 
        ? (ticket.assignedTo || null) 
        : ticket.createdBy;

      if (notifyUserId) {
        await notificationService.createNotification({
          recipientId: notifyUserId,
          type: NOTIFICATION_TYPES.TICKET_REPLY || 'system',
          title: `Reply on Ticket: ${ticket.ticketNumber}`,
          message: `${req.user.personalInfo?.firstName || 'User'} replied to ticket "${ticket.subject}"`,
          relatedEntity: { entityType: 'SupportTicket', entityId: ticket._id },
          actionUrl: isReplierCreator ? `/support/tickets` : `/support`,
        });
      }
    } catch {
      // Ignore notification failure
    }

    res.status(200).json({
      success: true,
      message: 'Reply sent successfully',
      data: updated,
    });
  }),

  // PATCH /api/support/:id/status
  updateStatus: catchAsync(async (req, res) => {
    const { id } = req.params;
    const { status } = req.body;

    if (!Object.values(SUPPORT_TICKET_STATUS).includes(status)) {
      throw new BadRequestError(`Invalid status: ${status}`);
    }

    const ticket = await SupportTicket.findById(id);
    if (!ticket) {
      throw new NotFoundError('Ticket not found');
    }

    ticket.status = status;
    if (status === SUPPORT_TICKET_STATUS.RESOLVED) {
      ticket.resolvedAt = new Date();
    } else if (status === SUPPORT_TICKET_STATUS.CLOSED) {
      ticket.closedAt = new Date();
    }

    await ticket.save();

    const updated = await SupportTicket.findById(id)
      .populate('createdBy', USER_POPULATE_FIELDS)
      .populate('assignedTo', USER_POPULATE_FIELDS)
      .populate('messages.senderId', 'personalInfo.firstName personalInfo.lastName personalInfo.email')
      .lean();

    // Notify ticket owner
    try {
      if (ticket.createdBy.toString() !== req.user._id.toString()) {
        await notificationService.createNotification({
          recipientId: ticket.createdBy,
          type: NOTIFICATION_TYPES.TICKET_UPDATED || 'system',
          title: `Ticket Status Updated: ${ticket.ticketNumber}`,
          message: `Your ticket status is now "${status.toUpperCase()}"`,
          relatedEntity: { entityType: 'SupportTicket', entityId: ticket._id },
          actionUrl: `/support`,
        });
      }
    } catch {
      // ignore
    }

    res.status(200).json({
      success: true,
      message: `Ticket status updated to ${status}`,
      data: updated,
    });
  }),

  // PATCH /api/support/:id/assign
  assignTicket: catchAsync(async (req, res) => {
    const { id } = req.params;
    const { adminId } = req.body;

    const ticket = await SupportTicket.findById(id);
    if (!ticket) {
      throw new NotFoundError('Ticket not found');
    }

    ticket.assignedTo = adminId || null;
    if (ticket.status === SUPPORT_TICKET_STATUS.OPEN && adminId) {
      ticket.status = SUPPORT_TICKET_STATUS.IN_PROGRESS;
    }

    await ticket.save();

    const updated = await SupportTicket.findById(id)
      .populate('createdBy', USER_POPULATE_FIELDS)
      .populate('assignedTo', USER_POPULATE_FIELDS)
      .populate('messages.senderId', 'personalInfo.firstName personalInfo.lastName personalInfo.email')
      .lean();

    // Notify assigned admin
    if (adminId && adminId.toString() !== req.user._id.toString()) {
      try {
        await notificationService.createNotification({
          recipientId: adminId,
          type: NOTIFICATION_TYPES.TICKET_UPDATED || 'system',
          title: `Ticket Assigned: ${ticket.ticketNumber}`,
          message: `You were assigned to ticket "${ticket.subject}"`,
          relatedEntity: { entityType: 'SupportTicket', entityId: ticket._id },
          actionUrl: `/support/tickets`,
        });
      } catch {
        // ignore
      }
    }

    res.status(200).json({
      success: true,
      message: 'Ticket assigned successfully',
      data: updated,
    });
  }),
};

module.exports = supportController;
