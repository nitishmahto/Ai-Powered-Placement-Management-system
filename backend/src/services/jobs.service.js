const crypto = require('crypto');
const mongoose = require('mongoose');
const JobPosting = require('../models/JobPosting.model');

const memoryJobs = [];
const isDbReady = () => mongoose.connection.readyState === 1;

function normalizeJob(doc = {}) {
  return {
    _id: String(doc._id || doc.id || ''),
    companyId: String(doc.company?._id || doc.company || ''),
    companyName: String(doc.companyName || '').trim(),
    title: String(doc.title || '').trim(),
    category: String(doc.category || '').trim(),
    location: String(doc.location || '').trim(),
    workMode: String(doc.workMode || '').trim(),
    description: String(doc.description || '').trim(),
    skills: Array.isArray(doc.skills) ? doc.skills.map((skill) => String(skill || '').trim()).filter(Boolean) : [],
    minExperience: String(doc.minExperience || '').trim(),
    minAtsScore: Number(doc.minAtsScore || 0),
    salaryRange: String(doc.salaryRange || '').trim(),
    deadline: doc.deadline || null,
    status: String(doc.status || 'active').trim(),
    createdAt: doc.createdAt || new Date(),
  };
}

function normalizeSkillsInput(value) {
  if (Array.isArray(value)) {
    return value.map((skill) => String(skill || '').trim()).filter(Boolean);
  }

  return String(value || '')
    .split(',')
    .map((skill) => skill.trim())
    .filter(Boolean);
}

function normalizeJobPayload(payload = {}, { allowStatus = false } = {}) {
  const normalized = {};

  if (Object.prototype.hasOwnProperty.call(payload, 'title')) normalized.title = String(payload.title || '').trim();
  if (Object.prototype.hasOwnProperty.call(payload, 'category')) normalized.category = String(payload.category || '').trim();
  if (Object.prototype.hasOwnProperty.call(payload, 'location')) normalized.location = String(payload.location || '').trim();
  if (Object.prototype.hasOwnProperty.call(payload, 'workMode')) normalized.workMode = String(payload.workMode || 'Remote').trim();
  if (Object.prototype.hasOwnProperty.call(payload, 'description')) normalized.description = String(payload.description || '').trim();
  if (Object.prototype.hasOwnProperty.call(payload, 'skills')) normalized.skills = normalizeSkillsInput(payload.skills);
  if (Object.prototype.hasOwnProperty.call(payload, 'minExperience')) normalized.minExperience = String(payload.minExperience || '').trim();
  if (Object.prototype.hasOwnProperty.call(payload, 'salaryRange')) normalized.salaryRange = String(payload.salaryRange || '').trim();
  if (Object.prototype.hasOwnProperty.call(payload, 'deadline')) normalized.deadline = payload.deadline || null;
  if (Object.prototype.hasOwnProperty.call(payload, 'minAtsScore')) {
    const score = Number(payload.minAtsScore || 0);
    normalized.minAtsScore = Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : 0;
  }
  if (allowStatus && Object.prototype.hasOwnProperty.call(payload, 'status')) {
    normalized.status = ['active', 'draft', 'closed'].includes(String(payload.status || '').trim().toLowerCase())
      ? String(payload.status || '').trim().toLowerCase()
      : 'active';
  }

  return normalized;
}

function matchesJobFilters(job, { search, category } = {}) {
  const searchTerm = String(search || '').trim().toLowerCase();
  const categoryTerm = String(category || '').trim().toLowerCase();

  if (searchTerm) {
    const haystack = [
      job.title,
      job.companyName,
      job.location,
      job.description,
      job.category,
      ...(job.skills || []),
    ].join(' ').toLowerCase();
    if (!haystack.includes(searchTerm)) return false;
  }

  if (categoryTerm && categoryTerm !== 'all') {
    const field = `${job.category} ${job.title}`.toLowerCase();
    if (!field.includes(categoryTerm)) return false;
  }

  return true;
}

async function listJobs(filters = {}) {
  if (isDbReady()) {
    const docs = await JobPosting.find({ status: 'active' }).sort({ createdAt: -1 }).lean();
    return docs.map(normalizeJob).filter((job) => matchesJobFilters(job, filters));
  }

  return memoryJobs
    .map(normalizeJob)
    .filter((job) => job.status === 'active')
    .filter((job) => matchesJobFilters(job, filters))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

async function getJobById(jobId) {
  if (isDbReady()) {
    const doc = await JobPosting.findById(jobId).lean();
    return doc ? normalizeJob(doc) : null;
  }

  const job = memoryJobs.find((entry) => String(entry._id) === String(jobId));
  return job ? normalizeJob(job) : null;
}

async function listJobsByCompany(companyId) {
  if (isDbReady()) {
    const docs = await JobPosting.find({ company: companyId }).sort({ createdAt: -1 }).lean();
    return docs.map(normalizeJob);
  }

  return memoryJobs
    .filter((job) => String(job.companyId || job.company) === String(companyId))
    .map(normalizeJob)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

async function countActiveJobs() {
  if (isDbReady()) {
    return JobPosting.countDocuments({ status: 'active' });
  }

  return memoryJobs.filter((job) => job.status === 'active').length;
}

async function getRecentJobs(limit = 5) {
  const safeLimit = Math.max(1, Number(limit) || 5);
  const jobs = await listJobs();
  return jobs.slice(0, safeLimit);
}

async function createJob(companyUser, payload) {
  const title = String(payload.title || '').trim();
  if (!title) throw Object.assign(new Error('Job title is required'), { status: 400 });
  const normalizedPayload = normalizeJobPayload(payload);

  const jobData = {
    company: companyUser._id || companyUser.id,
    companyName: companyUser.companyName || companyUser.name || companyUser.username,
    title,
    category: normalizedPayload.category || title,
    location: normalizedPayload.location || '',
    workMode: normalizedPayload.workMode || 'Remote',
    description: normalizedPayload.description || '',
    skills: normalizedPayload.skills || [],
    minExperience: normalizedPayload.minExperience || '',
    minAtsScore: normalizedPayload.minAtsScore || 0,
    salaryRange: normalizedPayload.salaryRange || '',
    deadline: normalizedPayload.deadline || null,
    status: 'active',
  };

  if (isDbReady()) {
    const doc = await JobPosting.create(jobData);
    return normalizeJob(doc);
  }

  const job = normalizeJob({
    _id: crypto.randomUUID(),
    ...jobData,
    createdAt: new Date(),
  });
  memoryJobs.unshift(job);
  return job;
}

async function updateJob(companyId, jobId, payload) {
  const normalizedPayload = normalizeJobPayload(payload, { allowStatus: true });

  if (Object.prototype.hasOwnProperty.call(normalizedPayload, 'title') && !normalizedPayload.title) {
    throw Object.assign(new Error('Job title is required'), { status: 400 });
  }

  if (isDbReady()) {
    const job = await JobPosting.findOneAndUpdate(
      { _id: jobId, company: companyId },
      { $set: normalizedPayload },
      { new: true, runValidators: true },
    ).lean();

    if (!job) throw Object.assign(new Error('Job not found for this recruiter'), { status: 404 });
    return normalizeJob(job);
  }

  const index = memoryJobs.findIndex((job) => (
    String(job._id || job.id) === String(jobId) && String(job.companyId || job.company) === String(companyId)
  ));

  if (index === -1) throw Object.assign(new Error('Job not found for this recruiter'), { status: 404 });

  memoryJobs[index] = {
    ...memoryJobs[index],
    ...normalizedPayload,
    updatedAt: new Date(),
  };

  return normalizeJob(memoryJobs[index]);
}

module.exports = {
  listJobs,
  listJobsByCompany,
  getJobById,
  countActiveJobs,
  getRecentJobs,
  createJob,
  updateJob,
};
