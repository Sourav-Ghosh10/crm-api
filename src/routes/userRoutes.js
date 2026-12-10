const express = require('express');
const userController = require('../controllers/userController');
const { authenticate } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
    createUserSchema,
    updateUserSchema,
    idParamSchema,
    documentIdParamSchema,
    userQuerySchema,
    statusToggleSchema,
    changePasswordSchema,
    adjustTimezoneHoursSchema,
} = require('../validators/userValidator');

const router = express.Router();

// Protect all routes
router.use(authenticate);

/**
 * @swagger
 * tags:
 *   name: Users
 *   description: User management
 */

/**
 * @swagger
 * /api/users:
 *   post:
 *     summary: Create a new user
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - employeeId
 *               - username
 *               - password
 *               - personalInfo
 *               - employment
 *             properties:
 *               employeeId:
 *                 type: string
 *               username:
 *                 type: string
 *               password:
 *                 type: string
 *               personalInfo:
 *                 type: object
 *                 properties:
 *                   firstName:
 *                     type: string
 *                   lastName:
 *                     type: string
 *                   email:
 *                     type: string
 *                   phone:
 *                     type: string
 *               employment:
 *                 type: object
 *                 properties:
 *                   role:
 *                     type: string
 *                   department:
 *                     type: string
 *                   designation:
 *                     type: string
 *                   employmentType:
 *                     type: string
 *     responses:
 *       201:
 *         description: User created successfully
 *       400:
 *         description: Validation error
 *       409:
 *         description: User already exists
 *   get:
 *     summary: Get all users
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: List of users
 */
router.post('/', validate(createUserSchema), userController.createUser);
router.get('/', validate(userQuerySchema, 'query'), userController.getUsers);

router.get('/timezones-summary', userController.getTimezonesSummary);
router.post('/adjust-timezone-hours', validate(adjustTimezoneHoursSchema), userController.adjustTimezoneHours);

/**
 * @swagger
 * /api/users/{id}:
 *   get:
 *     summary: Get user by ID
 *     tags: [Users]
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
 *         description: User details
 *       404:
 *         description: User not found
 *   put:
 *     summary: Update user
 *     tags: [Users]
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
 *         description: User updated
 *   delete:
 *     summary: Deactivate user
 *     tags: [Users]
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
 *         description: User deactivated
 */
const { avatarUpload, documentUpload } = require('../middleware/upload');
const userDocumentController = require('../controllers/userDocumentController');

router.get('/:id', validate(idParamSchema, 'params'), userController.getUserById);
router.put('/:id', validate(idParamSchema, 'params'), validate(updateUserSchema), userController.updateUser);
router.post('/:id/avatar', validate(idParamSchema, 'params'), avatarUpload.single('avatar'), userController.uploadAvatar);
router.delete('/:id/avatar', validate(idParamSchema, 'params'), userController.deleteAvatar);
router.get('/:id/documents', validate(idParamSchema, 'params'), userDocumentController.listDocuments);
router.post('/:id/documents', validate(idParamSchema, 'params'), documentUpload.single('document'), userDocumentController.uploadDocument);
router.get('/:id/documents/:docId/download', validate(documentIdParamSchema, 'params'), userDocumentController.downloadDocument);
router.delete('/:id/documents/:docId', validate(documentIdParamSchema, 'params'), userDocumentController.deleteDocument);
router.put('/:id/change-password', validate(idParamSchema, 'params'), validate(changePasswordSchema), userController.changePassword);
router.delete('/:id', validate(idParamSchema, 'params'), validate(statusToggleSchema, 'query'), userController.deleteUser);

router.get('/:userId/location-history', require('../controllers/locationController').getLocationHistory);

module.exports = router;
