const express = require('express');
const locationController = require('../controllers/locationController');
const { authenticate } = require('../middleware/auth');
const catchAsync = require('../utils/catchAsync');

const router = express.Router();

// Protect all routes
router.use(authenticate);

/**
 * @swagger
 * tags:
 *   name: Location
 *   description: Employee location tracking
 */

/**
 * @swagger
 * /api/location/track:
 *   post:
 *     summary: Track employee GPS location
 *     tags: [Location]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               latitude:
 *                 type: number
 *               longitude:
 *                 type: number
 *               accuracy:
 *                 type: number
 *     responses:
 *       200:
 *         description: Location recorded
 */
router.post('/track', catchAsync(locationController.trackLocation));

/**
 * @swagger
 * /api/location/history/{userId}:
 *   get:
 *     summary: Get location history for a user
 *     tags: [Location]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: userId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Location history
 */
router.get('/history/:userId', catchAsync(locationController.getLocationHistory));

/**
 * @swagger
 * /api/location/last-active:
 *   get:
 *     summary: Get last active locations of employees
 *     tags: [Location]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Last active locations
 */
router.get('/last-active', catchAsync(locationController.getLastActiveLocations));

module.exports = router;
