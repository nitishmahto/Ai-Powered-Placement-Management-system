const jobsService = require('../services/jobs.service');
const resumeAnalysisService = require('../services/resumeAnalysis.service');
const applicationsService = require('../services/applications.service');

function normalizeSkillSet(values = []) {
  return new Set(values.map((value) => String(value || '').trim().toLowerCase()).filter(Boolean));
}

function computeJobMatch(job, latestAnalysis) {
  if (!latestAnalysis) {
    return {
      matchPercentage: null,
      matchedKeywords: [],
      missingKeywords: job.skills || [],
    };
  }

  const skillSet = normalizeSkillSet(latestAnalysis.matchedSkills || []);
  const matchedKeywords = (job.skills || []).filter((skill) => skillSet.has(String(skill).toLowerCase()));
  const missingKeywords = (job.skills || []).filter((skill) => !skillSet.has(String(skill).toLowerCase()));

  const skillRatio = job.skills?.length ? matchedKeywords.length / job.skills.length : 0;
  const targetRole = String(latestAnalysis.targetRole || '').trim().toLowerCase();
  const titleText = `${job.title} ${job.category}`.toLowerCase();
  const titleBoost = targetRole && titleText.includes(targetRole) ? 0.2 : 0;
  const matchPercentage = Math.round(Math.min(100, (skillRatio * 0.8 + titleBoost) * 100));

  return {
    matchPercentage,
    matchedKeywords,
    missingKeywords,
  };
}

const listJobs = async (req, res, next) => {
  try {
    const jobs = await jobsService.listJobs({
      search: req.query.search,
      category: req.query.category,
    });
    const latestAnalysis = req.user.role === 'student'
      ? (await resumeAnalysisService.getResumeHistory(req.user.id, 1))[0]
      : null;

    const enrichedJobs = jobs.map((job) => ({
      ...job,
      ...computeJobMatch(job, latestAnalysis),
    }));

    res.status(200).json({ jobs: enrichedJobs });
  } catch (err) {
    next(err);
  }
};

const listCompanyJobs = async (req, res, next) => {
  try {
    if (req.user.role !== 'company') {
      throw Object.assign(new Error('Only company accounts can access recruiter job data'), { status: 403 });
    }

    const jobs = await jobsService.listJobsByCompany(req.user.id);
    const applicationCounts = await applicationsService.countApplicationsByJobIds(jobs.map((job) => job._id));

    res.status(200).json({
      jobs: jobs.map((job) => ({
        ...job,
        applicantCount: Number(applicationCounts[job._id] || 0),
      })),
    });
  } catch (err) {
    next(err);
  }
};

const createJob = async (req, res, next) => {
  try {
    if (req.user.role !== 'company') {
      throw Object.assign(new Error('Only company accounts can create jobs'), { status: 403 });
    }

    const job = await jobsService.createJob(req.user, req.body || {});
    res.status(201).json({ message: 'Job posting saved', job });
  } catch (err) {
    next(err);
  }
};

const updateJob = async (req, res, next) => {
  try {
    if (req.user.role !== 'company') {
      throw Object.assign(new Error('Only company accounts can update jobs'), { status: 403 });
    }

    const job = await jobsService.updateJob(req.user.id, req.params.jobId, req.body || {});
    res.status(200).json({ message: 'Job posting updated', job });
  } catch (err) {
    next(err);
  }
};

module.exports = { listJobs, listCompanyJobs, createJob, updateJob };
