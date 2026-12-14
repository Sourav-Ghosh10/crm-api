const express = require('express');
const supportController = require('../controllers/supportController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const upload = require('../middleware/upload');
const {
  updateStatusSchema,
  assignTicketSchema,
  updateSettingsSchema,
} = require('../validators/supportValidator');
const { USER_ROLES } = require('../config/constants');

const router = express.Router();

router.use(authenticate);

/**
 * @swagger
 * tags:
 *   name: Support Tickets
 *   description: Support and issue ticket management (mounted at /api/support and /api/tickets)
 */

/**
 * @swagger
 * /api/support/settings:
 *   get:
 *     summary: Get support ticket settings
 *     tags: [Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Support settings
 *   patch:
 *     summary: Update support ticket settings
 *     tags: [Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Support settings updated
 */
// Settings
router.get('/settings', supportController.getSettings);
router.patch(
  '/settings',
  authorize(USER_ROLES.ADMIN, USER_ROLES.HR),
  validate(updateSettingsSchema),
  supportController.updateSettings
);

/**
 * @swagger
 * /api/support/create:
 *   post:
 *     summary: Create a support ticket
 *     tags: [Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               subject:
 *                 type: string
 *               description:
 *                 type: string
 *               category:
 *                 type: string
 *               priority:
 *                 type: string
 *               attachments:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *     responses:
 *       201:
 *         description: Ticket created
 */
// Ticket CRUD & Actions
router.post(
  '/create',
  upload.any(),
  supportController.createTicket
);

/**
 * @swagger
 * /api/support/my-tickets:
 *   get:
 *     summary: Get support tickets created by the authenticated user
 *     tags: [Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: User support tickets
 */
router.get('/my-tickets', supportController.getMyTickets);

/**
 * @swagger
 * /api/support/all:
 *   get:
 *     summary: Get all support tickets (Admin / HR / Manager)
 *     tags: [Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: All support tickets
 */
router.get(
  '/all',
  authorize(USER_ROLES.ADMIN, USER_ROLES.HR, USER_ROLES.MANAGER),
  supportController.getAllTickets
);

/**
 * @swagger
 * /api/support/{id}:
 *   get:
 *     summary: Get support ticket details by ID
 *     tags: [Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Support ticket details
 */
router.get('/:id', supportController.getTicketById);

/**
 * @swagger
 * /api/support/{id}/reply:
 *   post:
 *     summary: Reply to a support ticket
 *     tags: [Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               message:
 *                 type: string
 *               attachments:
 *                 type: array
 *                 items:
 *                   type: string
 *                   format: binary
 *     responses:
 *       200:
 *         description: Reply added
 */
router.post(
  '/:id/reply',
  upload.any(),
  supportController.replyToTicket
);

/**
 * @swagger
 * /api/support/{id}/status:
 *   patch:
 *     summary: Update support ticket status
 *     tags: [Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [status]
 *             properties:
 *               status:
 *                 type: string
 *     responses:
 *       200:
 *         description: Ticket status updated
 */
router.patch(
  '/:id/status',
  validate(updateStatusSchema),
  supportController.updateStatus
);

/**
 * @swagger
 * /api/support/{id}/assign:
 *   patch:
 *     summary: Assign a support ticket to a user
 *     tags: [Support Tickets]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [assignedTo]
 *             properties:
 *               assignedTo:
 *                 type: string
 *     responses:
 *       200:
 *         description: Ticket assigned
 */
router.patch(
  '/:id/assign',
  authorize(USER_ROLES.ADMIN, USER_ROLES.HR),
  validate(assignTicketSchema),
  supportController.assignTicket
);

module.exports = router;
