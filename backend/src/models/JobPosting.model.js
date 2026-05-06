const mongoose = require('mongoose');

const jobPostingSchema = new mongoose.Schema({
  company:     { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  companyName: { type: String, required: true, trim: true },
  title:       { type: String, required: true, trim: true },
  category:    { type: String, trim: true },
  location:    { type: String, trim: true },
  workMode:    { type: String, trim: true, default: 'Remote' },
  description: { type: String, trim: true },
  skills:      { type: [String], default: [] },
  minExperience: { type: String, trim: true, default: '' },
  minAtsScore:   { type: Number, min: 0, max: 100, default: 0 },
  salaryRange: { type: String, trim: true },
  deadline:    { type: Date },
  status:      { type: String, enum: ['active', 'draft', 'closed'], default: 'active' },
}, { timestamps: true });

module.exports = mongoose.model('JobPosting', jobPostingSchema);
