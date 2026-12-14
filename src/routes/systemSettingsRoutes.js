const express = require('express');
const router = express.Router();
const systemSettingsController = require('../controllers/systemSettingsController');
const { authenticate, authorize } = require('../middleware/auth');

// All settings routes below are protected and restricted to Admin
router.use(authenticate);
router.use(authorize('admin', 'super admin'));

/**
 * @swagger
 * tags:
 *   name: System Settings
 *   description: Global system configuration settings
 */

/**
 * @swagger
 * /api/system-settings:
 *   get:
 *     summary: Get all system settings
 *     tags: [System Settings]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: System settings list
 *   post:
 *     summary: Create or update a system setting
 *     tags: [System Settings]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [key, value]
 *             properties:
 *               key:
 *                 type: string
 *               value:
 *                 type: string
 *               description:
 *                 type: string
 *     responses:
 *       200:
 *         description: System setting saved
 */
router.route('/')
    .get(systemSettingsController.getSettings)
    .post(systemSettingsController.updateSetting);

/**
 * @swagger
 * /api/system-settings/{key}:
 *   get:
 *     summary: Get a system setting by key
 *     tags: [System Settings]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: key
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: System setting value
 */
router.route('/:key')
    .get(systemSettingsController.getSettingByKey);

module.exports = router;
