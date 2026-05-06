const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { getOverview } = require('../controllers/admin.controller');

const router = express.Router();

router.get('/overview', protect, getOverview);

module.exports = router;
