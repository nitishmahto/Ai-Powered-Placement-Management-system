const express = require('express');
const router = express.Router();
const {
  analyzeResume,
  matchJobs,
  improveResume,
  generateCareerGuidance,
  getCareerGuidanceHistory,
  getCareerGuidancePreset,
  getCareerGuidanceTopicDetail,
  chat,
  getInterviewHistory,
  startInterview,
  answerInterview,
  finishInterview,
} = require('../controllers/ai.controller');
const { protect } = require('../middleware/auth.middleware');

router.post('/analyze-resume', protect, analyzeResume);
router.post('/match-jobs',     protect, matchJobs);
router.post('/improve-resume', protect, improveResume);
router.get('/career-guidance-preset/:stage', protect, getCareerGuidancePreset);
router.get('/career-guidance-history', protect, getCareerGuidanceHistory);
router.post('/career-guidance', protect, generateCareerGuidance);
router.post('/career-guidance-topic-detail', protect, getCareerGuidanceTopicDetail);
router.post('/chat',           protect, chat);
router.get('/interview-history', protect, getInterviewHistory);
router.post('/interview-start', protect, startInterview);
router.post('/interview-answer', protect, answerInterview);
router.post('/interview-finish', protect, finishInterview);

module.exports = router;
