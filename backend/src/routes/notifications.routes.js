const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { getNotifications, markAllRead } = require('../controllers/notifications.controller');

const router = express.Router();

router.get('/', protect, getNotifications);
router.patch('/read-all', protect, markAllRead);

module.exports = router;
