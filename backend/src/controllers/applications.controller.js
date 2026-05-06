const applicationsService = require('../services/applications.service');

const getMyApplications = async (req, res, next) => {
  try {
    const applications = await applicationsService.getStudentApplications(req.user.id);
    res.status(200).json({ applications });
  } catch (err) {
    next(err);
  }
};

const applyToJob = async (req, res, next) => {
  try {
    if (req.user.role !== 'student') {
      throw Object.assign(new Error('Only students can apply to jobs'), { status: 403 });
    }

    const application = await applicationsService.applyToJob(req.user.id, req.body.jobId);
    res.status(201).json({ message: 'Application submitted', application });
  } catch (err) {
    next(err);
  }
};

const getCompanyApplications = async (req, res, next) => {
  try {
    if (req.user.role !== 'company') {
      throw Object.assign(new Error('Only company accounts can access applicants'), { status: 403 });
    }

    const applications = await applicationsService.getCompanyApplications(req.user.id, {
      jobId: req.query.jobId,
      status: req.query.status,
    });
    res.status(200).json({ applications });
  } catch (err) {
    next(err);
  }
};

const updateApplicationStatus = async (req, res, next) => {
  try {
    if (req.user.role !== 'company') {
      throw Object.assign(new Error('Only company accounts can update application status'), { status: 403 });
    }

    const application = await applicationsService.updateApplicationStatus(req.user.id, req.params.applicationId, req.body || {});
    res.status(200).json({ message: 'Application status updated', application });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getMyApplications,
  applyToJob,
  getCompanyApplications,
  updateApplicationStatus,
};
