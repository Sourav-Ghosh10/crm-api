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

/**
 * @swagger
 * /api/users/timezones-summary:
 *   get:
 *     summary: Get employee count grouped by timezone
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Timezone summary list
 */
router.get('/timezones-summary', userController.getTimezonesSummary);

/**
 * @swagger
 * /api/users/adjust-timezone-hours:
 *   post:
 *     summary: Bulk adjust working hours for users in a timezone
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [timezone, direction]
 *             properties:
 *               timezone:
 *                 type: string
 *               direction:
 *                 type: string
 *                 enum: [add, subtract]
 *               hours:
 *                 type: integer
 *               minutes:
 *                 type: integer
 *               syncFutureSchedules:
 *                 type: boolean
 *     responses:
 *       200:
 *         description: Working hours adjusted
 */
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

/**
 * @swagger
 * /api/users/{id}/avatar:
 *   post:
 *     summary: Upload or update user profile image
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
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               avatar:
 *                 type: string
 *                 format: binary
 *     responses:
 *       200:
 *         description: Profile image updated
 *   delete:
 *     summary: Remove user profile image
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
 *         description: Profile image removed
 */
router.post('/:id/avatar', validate(idParamSchema, 'params'), avatarUpload.single('avatar'), userController.uploadAvatar);
router.delete('/:id/avatar', validate(idParamSchema, 'params'), userController.deleteAvatar);

/**
 * @swagger
 * /api/users/{id}/documents:
 *   get:
 *     summary: List documents for a user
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
 *         description: List of user documents
 *   post:
 *     summary: Upload a document for a user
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
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               document:
 *                 type: string
 *                 format: binary
 *               title:
 *                 type: string
 *               category:
 *                 type: string
 *     responses:
 *       201:
 *         description: Document uploaded
 */
router.get('/:id/documents', validate(idParamSchema, 'params'), userDocumentController.listDocuments);
router.post('/:id/documents', validate(idParamSchema, 'params'), documentUpload.single('document'), userDocumentController.uploadDocument);

/**
 * @swagger
 * /api/users/{id}/documents/{docId}/download:
 *   get:
 *     summary: Download or preview a user document
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: docId
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: preview
 *         schema:
 *           type: boolean
 *     responses:
 *       200:
 *         description: Document binary stream
 */
router.get('/:id/documents/:docId/download', validate(documentIdParamSchema, 'params'), userDocumentController.downloadDocument);

/**
 * @swagger
 * /api/users/{id}/documents/{docId}:
 *   delete:
 *     summary: Delete a user document
 *     tags: [Users]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *       - in: path
 *         name: docId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Document deleted
 */
router.delete('/:id/documents/:docId', validate(documentIdParamSchema, 'params'), userDocumentController.deleteDocument);

/**
 * @swagger
 * /api/users/{id}/change-password:
 *   put:
 *     summary: Change user password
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
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [password]
 *             properties:
 *               password:
 *                 type: string
 *               confirmPassword:
 *                 type: string
 *     responses:
 *       200:
 *         description: Password updated
 */
router.put('/:id/change-password', validate(idParamSchema, 'params'), validate(changePasswordSchema), userController.changePassword);
router.delete('/:id', validate(idParamSchema, 'params'), validate(statusToggleSchema, 'query'), userController.deleteUser);

/**
 * @swagger
 * /api/users/{userId}/location-history:
 *   get:
 *     summary: Get location history for a user
 *     tags: [Users]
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
 *         description: User location history
 */
router.get('/:userId/location-history', require('../controllers/locationController').getLocationHistory);

module.exports = router;
