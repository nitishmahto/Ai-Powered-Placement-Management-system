const mongoose = require('mongoose');

const interviewRoundSchema = new mongoose.Schema({
  question: {
    type: String,
    required: true,
    trim: true,
  },
  answer: {
    type: String,
    trim: true,
    default: '',
  },
  feedback: {
    type: String,
    trim: true,
    default: '',
  },
  score: {
    type: Number,
    min: 0,
    max: 100,
    default: null,
  },
  askedAt: {
    type: Date,
    default: Date.now,
  },
  answeredAt: {
    type: Date,
    default: null,
  },
}, { _id: true });

const interviewSessionSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  userRole: {
    type: String,
    trim: true,
    default: 'student',
  },
  targetRole: {
    type: String,
    required: true,
    trim: true,
  },
  focus: {
    type: String,
    trim: true,
    default: 'General Mix',
  },
  durationMinutes: {
    type: Number,
    default: 15,
    min: 5,
    max: 60,
  },
  specificSkills: {
    type: [String],
    default: [],
  },
  jobDescription: {
    type: String,
    trim: true,
    default: '',
  },
  jobUrl: {
    type: String,
    trim: true,
    default: '',
  },
  intro: {
    type: String,
    trim: true,
    default: '',
  },
  status: {
    type: String,
    enum: ['active', 'completed'],
    default: 'active',
  },
  maxQuestions: {
    type: Number,
    default: 5,
    min: 1,
    max: 20,
  },
  rounds: {
    type: [interviewRoundSchema],
    default: [],
  },
  averageScore: {
    type: Number,
    min: 0,
    max: 100,
    default: null,
  },
  finalScore: {
    type: Number,
    min: 0,
    max: 100,
    default: null,
  },
  strengths: {
    type: [String],
    default: [],
  },
  improvements: {
    type: [String],
    default: [],
  },
  summary: {
    type: String,
    trim: true,
    default: '',
  },
}, { timestamps: true, collection: 'interview_sessions' });

module.exports = mongoose.model('InterviewSession', interviewSessionSchema);
