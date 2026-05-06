const mongoose = require('mongoose');

const careerPathSchema = new mongoose.Schema({
  title: {
    type: String,
    trim: true,
    default: '',
  },
  whyItFits: {
    type: String,
    trim: true,
    default: '',
  },
  educationRoute: {
    type: String,
    trim: true,
    default: '',
  },
  marketDemand: {
    type: String,
    trim: true,
    default: '',
  },
  futureOutlook: {
    type: String,
    trim: true,
    default: '',
  },
  salaryRange: {
    type: String,
    trim: true,
    default: '',
  },
  nextStep: {
    type: String,
    trim: true,
    default: '',
  },
}, { _id: false });

const marketPulseSchema = new mongoose.Schema({
  career: {
    type: String,
    trim: true,
    default: '',
  },
  demandLevel: {
    type: String,
    trim: true,
    default: '',
  },
  futureOutlook: {
    type: String,
    trim: true,
    default: '',
  },
  whyGrowing: {
    type: String,
    trim: true,
    default: '',
  },
}, { _id: false });

const roadmapPhaseSchema = new mongoose.Schema({
  phase: {
    type: String,
    trim: true,
    default: '',
  },
  actions: {
    type: [String],
    default: [],
  },
}, { _id: false });

const decisionBreakdownBlockSchema = new mongoose.Schema({
  label: {
    type: String,
    trim: true,
    default: '',
  },
  items: {
    type: [String],
    default: [],
  },
}, { _id: false });

const decisionBreakdownSchema = new mongoose.Schema({
  title: {
    type: String,
    trim: true,
    default: '',
  },
  summary: {
    type: String,
    trim: true,
    default: '',
  },
  blocks: {
    type: [decisionBreakdownBlockSchema],
    default: [],
  },
}, { _id: false });

const careerGuidanceSessionSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  educationStage: {
    type: String,
    trim: true,
    default: '',
  },
  favoriteSubjects: {
    type: [String],
    default: [],
  },
  interests: {
    type: [String],
    default: [],
  },
  strengths: {
    type: [String],
    default: [],
  },
  goals: {
    type: String,
    trim: true,
    default: '',
  },
  workStyle: {
    type: String,
    trim: true,
    default: '',
  },
  budget: {
    type: String,
    trim: true,
    default: '',
  },
  notes: {
    type: String,
    trim: true,
    default: '',
  },
  profileSummary: {
    type: String,
    trim: true,
    default: '',
  },
  bestMatchHeadline: {
    type: String,
    trim: true,
    default: '',
  },
  recommendedPaths: {
    type: [careerPathSchema],
    default: [],
  },
  marketPulse: {
    type: [marketPulseSchema],
    default: [],
  },
  roadmap: {
    type: [roadmapPhaseSchema],
    default: [],
  },
  nextActions: {
    type: [String],
    default: [],
  },
  avoidMistakes: {
    type: [String],
    default: [],
  },
  prioritySkills: {
    type: [String],
    default: [],
  },
  realityCheck: {
    type: String,
    trim: true,
    default: '',
  },
  decisionBreakdown: {
    type: decisionBreakdownSchema,
    default: () => ({}),
  },
}, { timestamps: true, collection: 'career_guidance_sessions' });

module.exports = mongoose.model('CareerGuidanceSession', careerGuidanceSessionSchema);
