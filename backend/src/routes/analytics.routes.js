const express = require('express');
const { getResumeHistory, getTopCandidates } = require('../controllers/analytics.controller');
const { protect } = require('../middleware/auth.middleware');

const router = express.Router();

router.get('/resume-history', protect, getResumeHistory);
router.get('/top-candidates', protect, getTopCandidates);

module.exports = router;
