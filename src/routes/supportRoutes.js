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

// Settings
router.get('/settings', supportController.getSettings);
router.patch(
  '/settings',
  authorize(USER_ROLES.ADMIN, USER_ROLES.HR),
  validate(updateSettingsSchema),
  supportController.updateSettings
);

// Ticket CRUD & Actions
router.post(
  '/create',
  upload.any(),
  supportController.createTicket
);

router.get('/my-tickets', supportController.getMyTickets);

router.get(
  '/all',
  authorize(USER_ROLES.ADMIN, USER_ROLES.HR, USER_ROLES.MANAGER),
  supportController.getAllTickets
);

router.get('/:id', supportController.getTicketById);

router.post(
  '/:id/reply',
  upload.any(),
  supportController.replyToTicket
);

router.patch(
  '/:id/status',
  validate(updateStatusSchema),
  supportController.updateStatus
);

router.patch(
  '/:id/assign',
  authorize(USER_ROLES.ADMIN, USER_ROLES.HR),
  validate(assignTicketSchema),
  supportController.assignTicket
);

module.exports = router;
