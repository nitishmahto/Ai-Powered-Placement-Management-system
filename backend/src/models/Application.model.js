const mongoose = require('mongoose');

const applicationSchema = new mongoose.Schema({
  student:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  job:         { type: mongoose.Schema.Types.ObjectId, ref: 'JobPosting', required: true },
  company:     { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  companyName: { type: String, trim: true },
  jobTitle:    { type: String, trim: true },
  status:      {
    type: String,
    enum: ['applied', 'in_review', 'shortlisted', 'interview_scheduled', 'rejected', 'offer'],
    default: 'applied',
  },
  interviewAt: { type: Date },
}, { timestamps: true });

applicationSchema.index({ student: 1, job: 1 }, { unique: true });

module.exports = mongoose.model('Application', applicationSchema);
