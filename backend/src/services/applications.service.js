const crypto = require('crypto');
const mongoose = require('mongoose');
const Application = require('../models/Application.model');
const jobsService = require('./jobs.service');
const authService = require('./auth.service');
const resumeAnalysisService = require('./resumeAnalysis.service');

const memoryApplications = [];
const isDbReady = () => mongoose.connection.readyState === 1;

function buildTimeline(application) {
  const createdAt = application.createdAt;
  const interviewAt = application.interviewAt;
  const status = String(application.status || 'applied');

  const completed = (target) => ['in_review', 'shortlisted', 'interview_scheduled', 'offer'].includes(status) && target === 'resume';
  const recruiterDone = ['shortlisted', 'interview_scheduled', 'offer', 'rejected'].includes(status);

  if (status === 'rejected') {
    return [
      { title: 'Application Submitted', state: 'done', at: createdAt, note: 'Your application was received.' },
      { title: 'Resume Screened by ATS', state: 'done', at: createdAt, note: 'Initial ATS screening completed.' },
      { title: 'Recruiter Decision', state: 'rejected', at: application.updatedAt || createdAt, note: 'The application was not moved forward.' },
    ];
  }

  return [
    { title: 'Application Submitted', state: 'done', at: createdAt, note: 'Your application was received.' },
    { title: 'Resume Screened by ATS', state: completed('resume') ? 'done' : 'active', at: createdAt, note: 'Initial ATS screening in progress.' },
    { title: 'Recruiter Review', state: recruiterDone ? 'done' : 'pending', at: recruiterDone ? (application.updatedAt || createdAt) : null, note: recruiterDone ? 'Recruiter reviewed your profile.' : 'Waiting for recruiter review.' },
    { title: 'Interview', state: status === 'interview_scheduled' ? 'active' : status === 'offer' ? 'done' : 'pending', at: interviewAt || null, note: interviewAt ? `Scheduled for ${new Date(interviewAt).toLocaleString()}` : 'No interview scheduled yet.' },
    { title: 'Final Decision', state: status === 'offer' ? 'done' : 'pending', at: status === 'offer' ? (application.updatedAt || createdAt) : null, note: status === 'offer' ? 'Offer shared.' : 'Decision pending.' },
  ];
}

function normalizeApplication(doc = {}) {
  const normalized = {
    _id: String(doc._id || doc.id || ''),
    studentId: String(doc.student?._id || doc.student || ''),
    jobId: String(doc.job?._id || doc.job || ''),
    companyId: String(doc.company?._id || doc.company || ''),
    companyName: String(doc.companyName || doc.job?.companyName || '').trim(),
    jobTitle: String(doc.jobTitle || doc.job?.title || '').trim(),
    status: String(doc.status || 'applied'),
    interviewAt: doc.interviewAt || null,
    createdAt: doc.createdAt || new Date(),
    updatedAt: doc.updatedAt || doc.createdAt || new Date(),
  };

  return {
    ...normalized,
    timeline: buildTimeline(normalized),
  };
}

function candidateNotificationMessage(status, jobTitle, companyName, interviewAt) {
  switch (status) {
    case 'shortlisted':
      return `You were shortlisted for ${jobTitle} at ${companyName}.`;
    case 'rejected':
      return `Your application for ${jobTitle} at ${companyName} was not selected.`;
    case 'interview_scheduled':
      return `Your interview for ${jobTitle} at ${companyName} is scheduled${interviewAt ? ` on ${new Date(interviewAt).toLocaleString()}` : ''}.`;
    case 'offer':
      return `You received an offer update for ${jobTitle} at ${companyName}.`;
    case 'in_review':
      return `Your application for ${jobTitle} at ${companyName} is now under review.`;
    default:
      return `Your application status for ${jobTitle} at ${companyName} was updated.`;
  }
}

function buildApplicantSkillMatch(jobSkills = [], analysis = null) {
  const matchedSet = new Set((analysis?.matchedSkills || []).map((skill) => String(skill || '').trim().toLowerCase()).filter(Boolean));
  const normalizedJobSkills = (jobSkills || []).map((skill) => String(skill || '').trim()).filter(Boolean);
  const matchedSkills = normalizedJobSkills.filter((skill) => matchedSet.has(skill.toLowerCase()));
  const missingSkills = normalizedJobSkills.filter((skill) => !matchedSet.has(skill.toLowerCase()));

  return {
    matchedSkills,
    missingSkills,
  };
}

function normalizeCompanyApplication(doc = {}, { student = {}, job = {}, analysis = null } = {}) {
  const base = normalizeApplication(doc);
  const skillMatch = buildApplicantSkillMatch(job.skills || [], analysis);

  return {
    ...base,
    candidateName: String(student.name || student.username || 'Candidate').trim(),
    candidateEmail: String(student.email || '').trim(),
    candidateUsername: String(student.username || '').trim(),
    university: String(student.university || '').trim(),
    degree: String(student.degree || '').trim(),
    graduationYear: String(student.graduationYear || '').trim(),
    bio: String(student.bio || '').trim(),
    linkedinUrl: String(student.linkedinUrl || '').trim(),
    githubUrl: String(student.githubUrl || '').trim(),
    overallScore: analysis ? Number(analysis.overallScore || 0) : null,
    analysesRun: analysis ? Number(analysis.analysesRun || 0) : 0,
    targetRole: String(analysis?.targetRole || '').trim(),
    matchedSkills: skillMatch.matchedSkills,
    missingSkills: skillMatch.missingSkills,
    requiredSkills: Array.isArray(job.skills) ? job.skills : [],
  };
}

async function applyToJob(studentId, jobId) {
  const job = await jobsService.getJobById(jobId);
  if (!job || job.status !== 'active') {
    throw Object.assign(new Error('Job not found'), { status: 404 });
  }

  if (isDbReady()) {
    const existing = await Application.findOne({ student: studentId, job: jobId });
    if (existing) throw Object.assign(new Error('You already applied to this job'), { status: 409 });

    const doc = await Application.create({
      student: studentId,
      job: jobId,
      company: job.companyId,
      companyName: job.companyName,
      jobTitle: job.title,
      status: 'applied',
    });

    try {
      await authService.pushNotification(studentId, {
        message: `Application submitted for ${job.title} at ${job.companyName}.`,
        type: 'info',
      });
    } catch (_) {}

    return normalizeApplication(doc);
  }

  const exists = memoryApplications.find((application) => (
    String(application.student) === String(studentId) && String(application.job) === String(jobId)
  ));
  if (exists) throw Object.assign(new Error('You already applied to this job'), { status: 409 });

  const entry = normalizeApplication({
    _id: crypto.randomUUID(),
    student: studentId,
    job: jobId,
    company: job.companyId,
    companyName: job.companyName,
    jobTitle: job.title,
    status: 'applied',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  memoryApplications.unshift(entry);

  try {
    await authService.pushNotification(studentId, {
      message: `Application submitted for ${job.title} at ${job.companyName}.`,
      type: 'info',
    });
  } catch (_) {}

  return entry;
}

async function getStudentApplications(studentId) {
  if (isDbReady()) {
    const docs = await Application.find({ student: studentId })
      .sort({ createdAt: -1 })
      .lean();
    return docs.map(normalizeApplication);
  }

  return memoryApplications
    .filter((application) => String(application.studentId || application.student) === String(studentId))
    .map(normalizeApplication)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
}

async function countApplicationsByJobIds(jobIds = []) {
  const ids = [...new Set((jobIds || []).map((jobId) => String(jobId || '').trim()).filter(Boolean))];
  if (!ids.length) return {};

  if (isDbReady()) {
    const objectIds = ids
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (!objectIds.length) return {};

    const docs = await Application.aggregate([
      { $match: { job: { $in: objectIds } } },
      { $group: { _id: '$job', count: { $sum: 1 } } },
    ]);

    return docs.reduce((acc, doc) => {
      acc[String(doc._id)] = Number(doc.count || 0);
      return acc;
    }, {});
  }

  return ids.reduce((acc, jobId) => {
    acc[jobId] = memoryApplications.filter((application) => String(application.jobId || application.job) === jobId).length;
    return acc;
  }, {});
}

async function getCompanyApplications(companyId, filters = {}) {
  const normalizedCompanyId = String(companyId || '').trim();
  const jobIdFilter = String(filters.jobId || '').trim();
  const statusFilter = String(filters.status || '').trim().toLowerCase();

  let applications = [];
  let studentMap = {};
  let jobMap = {};

  if (isDbReady()) {
    const query = { company: normalizedCompanyId };
    if (jobIdFilter && mongoose.Types.ObjectId.isValid(jobIdFilter)) query.job = jobIdFilter;
    if (statusFilter && statusFilter !== 'all') query.status = statusFilter;

    const docs = await Application.find(query)
      .sort({ createdAt: -1 })
      .populate('student', 'name email username university degree graduationYear bio linkedinUrl githubUrl')
      .populate('job')
      .lean();

    applications = docs;
  } else {
    applications = memoryApplications
      .filter((application) => String(application.companyId || application.company) === normalizedCompanyId)
      .filter((application) => !jobIdFilter || String(application.jobId || application.job) === jobIdFilter)
      .filter((application) => !statusFilter || statusFilter === 'all' || String(application.status || '').toLowerCase() === statusFilter)
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

    const users = await authService.listUsers();
    studentMap = users.reduce((acc, user) => {
      acc[String(user._id || user.id)] = user;
      return acc;
    }, {});
  }

  const studentIds = [...new Set(applications.map((application) => String(application.student?._id || application.studentId || application.student || '')).filter(Boolean))];
  const analysisMap = await resumeAnalysisService.getLatestAnalysesByUserIds(studentIds);

  const result = [];
  for (const application of applications) {
    const student = application.student || studentMap[String(application.studentId || application.student || '')] || {};
    const jobId = String(application.job?._id || application.jobId || application.job || '');
    if (!jobMap[jobId]) {
      jobMap[jobId] = application.job || await jobsService.getJobById(jobId);
    }
    const job = jobMap[jobId] || {};
    const studentId = String(student._id || student.id || application.studentId || application.student || '');
    result.push(normalizeCompanyApplication(application, {
      student,
      job,
      analysis: analysisMap[studentId] || null,
    }));
  }

  return result;
}

async function updateApplicationStatus(companyId, applicationId, payload = {}) {
  const status = String(payload.status || '').trim().toLowerCase();
  const interviewAt = payload.interviewAt || null;
  const allowedStatuses = ['applied', 'in_review', 'shortlisted', 'interview_scheduled', 'rejected', 'offer'];

  if (!allowedStatuses.includes(status)) {
    throw Object.assign(new Error('Invalid application status'), { status: 400 });
  }

  let applicationDoc;
  if (isDbReady()) {
    applicationDoc = await Application.findOneAndUpdate(
      { _id: applicationId, company: companyId },
      { $set: { status, interviewAt: status === 'interview_scheduled' ? interviewAt || null : null } },
      { new: true },
    ).lean();
  } else {
    const index = memoryApplications.findIndex((application) => (
      String(application._id || application.id) === String(applicationId) && String(application.companyId || application.company) === String(companyId)
    ));

    if (index !== -1) {
      memoryApplications[index] = {
        ...memoryApplications[index],
        status,
        interviewAt: status === 'interview_scheduled' ? interviewAt || null : null,
        updatedAt: new Date(),
      };
      applicationDoc = memoryApplications[index];
    }
  }

  if (!applicationDoc) {
    throw Object.assign(new Error('Application not found for this recruiter'), { status: 404 });
  }

  const normalizedBase = normalizeApplication(applicationDoc);
  const studentId = normalizedBase.studentId;
  const job = await jobsService.getJobById(normalizedBase.jobId);

  try {
    await authService.pushNotification(studentId, {
      message: candidateNotificationMessage(status, normalizedBase.jobTitle, normalizedBase.companyName, normalizedBase.interviewAt),
      type: status === 'rejected' ? 'warning' : 'success',
    });
  } catch (_) {}

  const applications = await getCompanyApplications(companyId, { jobId: normalizedBase.jobId });
  return applications.find((application) => application._id === String(applicationId)) || {
    ...normalizedBase,
    requiredSkills: job?.skills || [],
  };
}

async function countApplications() {
  if (isDbReady()) {
    return Application.countDocuments({});
  }
  return memoryApplications.length;
}

async function getRecentApplications(limit = 5) {
  const safeLimit = Math.max(1, Number(limit) || 5);

  if (isDbReady()) {
    const docs = await Application.find({})
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .lean();
    return docs.map(normalizeApplication);
  }

  return memoryApplications
    .map(normalizeApplication)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, safeLimit);
}

module.exports = {
  applyToJob,
  getStudentApplications,
  getCompanyApplications,
  updateApplicationStatus,
  countApplicationsByJobIds,
  countApplications,
  getRecentApplications,
};
