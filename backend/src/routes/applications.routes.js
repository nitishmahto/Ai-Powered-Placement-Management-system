const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const {
  getMyApplications,
  applyToJob,
  getCompanyApplications,
  updateApplicationStatus,
} = require('../controllers/applications.controller');

const router = express.Router();

router.get('/me', protect, getMyApplications);
router.get('/company', protect, getCompanyApplications);
router.post('/', protect, applyToJob);
router.patch('/:applicationId/status', protect, updateApplicationStatus);

module.exports = router;
