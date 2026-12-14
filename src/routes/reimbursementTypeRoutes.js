const express = require('express');
const reimbursementTypeController = require('../controllers/reimbursementTypeController');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
    createReimbursementTypeSchema,
    updateReimbursementTypeSchema,
    reimbursementTypeQuerySchema,
} = require('../validators/reimbursementTypeValidator');
const { idParamSchema } = require('../validators/commonValidator');

const router = express.Router();

// Apply authentication to all routes
router.use(authenticate);

/**
 * @swagger
 * tags:
 *   name: Reimbursement Types
 *   description: Manage reimbursement categories
 */

/**
 * @swagger
 * /api/reimbursement-types/active:
 *   get:
 *     summary: Get active reimbursement types
 *     tags: [Reimbursement Types]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Active reimbursement types
 */
// Publicly available to authenticated users
router.get('/active', reimbursementTypeController.getActiveTypes);

/**
 * @swagger
 * /api/reimbursement-types:
 *   get:
 *     summary: Get all reimbursement types
 *     tags: [Reimbursement Types]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: List of reimbursement types
 *   post:
 *     summary: Create a reimbursement type
 *     tags: [Reimbursement Types]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name:
 *                 type: string
 *               description:
 *                 type: string
 *               isActive:
 *                 type: boolean
 *     responses:
 *       201:
 *         description: Reimbursement type created
 */
router
    .route('/')
    .post(validate(createReimbursementTypeSchema), reimbursementTypeController.createType)
    .get(validate(reimbursementTypeQuerySchema, 'query'), reimbursementTypeController.getAllTypes);

/**
 * @swagger
 * /api/reimbursement-types/{id}:
 *   put:
 *     summary: Update a reimbursement type
 *     tags: [Reimbursement Types]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *     responses:
 *       200:
 *         description: Reimbursement type updated
 */
router
    .route('/:id')
    .put(validate(idParamSchema, 'params'), validate(updateReimbursementTypeSchema), reimbursementTypeController.updateType);

/**
 * @swagger
 * /api/reimbursement-types/{id}/status:
 *   patch:
 *     summary: Toggle reimbursement type active status
 *     tags: [Reimbursement Types]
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
 *         description: Reimbursement type status updated
 */
router.patch(
    '/:id/status',
    validate(idParamSchema, 'params'),
    validate(updateReimbursementTypeSchema), // Using this as it allows partial updates
    reimbursementTypeController.toggleStatus
);

module.exports = router;
