const express = require('express');
const { protect } = require('../middleware/auth.middleware');
const { listJobs, listCompanyJobs, createJob, updateJob } = require('../controllers/jobs.controller');

const router = express.Router();

router.get('/', protect, listJobs);
router.get('/company', protect, listCompanyJobs);
router.post('/', protect, createJob);
router.patch('/:jobId', protect, updateJob);

module.exports = router;
