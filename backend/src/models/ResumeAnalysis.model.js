const mongoose = require('mongoose');

const resumeAnalysisSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  resumeText: {
    type: String,
    required: true,
    trim: true,
  },
  targetRole: {
    type: String,
    trim: true,
    default: '',
  },
  overallScore: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  keywordScore: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  formatScore: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  experienceScore: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  skillsScore: {
    type: Number,
    required: true,
    min: 0,
    max: 100,
  },
  matchedSkills: {
    type: [String],
    default: [],
  },
  missingSkills: {
    type: [String],
    default: [],
  },
  suggestions: {
    type: [String],
    default: [],
  },
  summary: {
    type: String,
    trim: true,
    default: '',
  },
}, { timestamps: true, collection: 'resume_analyses' });

module.exports = mongoose.model('ResumeAnalysis', resumeAnalysisSchema);
