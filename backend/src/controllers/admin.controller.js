const authService = require('../services/auth.service');
const resumeAnalysisService = require('../services/resumeAnalysis.service');
const jobsService = require('../services/jobs.service');
const applicationsService = require('../services/applications.service');

function formatMonthLabel(dateValue) {
  const date = new Date(dateValue);
  return date.toLocaleDateString(undefined, { month: 'short' });
}

function getLastMonths(count = 6) {
  const months = [];
  const cursor = new Date();
  cursor.setDate(1);
  cursor.setHours(0, 0, 0, 0);

  for (let index = count - 1; index >= 0; index -= 1) {
    const month = new Date(cursor.getFullYear(), cursor.getMonth() - index, 1);
    months.push(month);
  }

  return months;
}

const getOverview = async (req, res, next) => {
  try {
    const [users, recentAnalyses, recentJobs, recentApplications, activeJobs, applicationsCount] = await Promise.all([
      authService.listUsers(),
      resumeAnalysisService.getRecentAnalyses(6),
      jobsService.getRecentJobs(6),
      applicationsService.getRecentApplications(6),
      jobsService.countActiveJobs(),
      applicationsService.countApplications(),
    ]);

    const userMap = new Map(users.map((user) => [String(user._id || user.id), user]));
    const students = users.filter((user) => user.role === 'student');
    const companies = users.filter((user) => user.role === 'company');

    const growthMonths = getLastMonths(6);
    const growth = growthMonths.map((month) => {
      const monthKey = `${month.getFullYear()}-${month.getMonth()}`;
      const studentCount = students.filter((user) => {
        const created = new Date(user.createdAt || 0);
        return `${created.getFullYear()}-${created.getMonth()}` === monthKey;
      }).length;
      const companyCount = companies.filter((user) => {
        const created = new Date(user.createdAt || 0);
        return `${created.getFullYear()}-${created.getMonth()}` === monthKey;
      }).length;

      return {
        label: formatMonthLabel(month),
        students: studentCount,
        companies: companyCount,
      };
    });

    const activity = [
      ...companies.slice(0, 3).map((company) => ({
        message: `New company registered: ${company.companyName || company.name || company.username}`,
        createdAt: company.createdAt,
      })),
      ...recentAnalyses.map((analysis) => ({
        message: `${userMap.get(String(analysis.userId))?.name || 'A student'} ran Resume Analyzer`,
        createdAt: analysis.createdAt,
      })),
      ...recentJobs.map((job) => ({
        message: `Job posted: ${job.title} at ${job.companyName}`,
        createdAt: job.createdAt,
      })),
      ...recentApplications.map((application) => ({
        message: `${userMap.get(String(application.studentId))?.name || 'A student'} applied to ${application.jobTitle}`,
        createdAt: application.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 8);

    const userManagement = users.slice(0, 10).map((user) => ({
      _id: String(user._id || user.id),
      name: user.name || user.username,
      role: user.role,
      email: user.email,
      status: 'active',
      joinedAt: user.createdAt,
    }));

    res.status(200).json({
      stats: {
        totalStudents: students.length,
        totalCompanies: companies.length,
        activeJobs,
        applications: applicationsCount,
      },
      growth,
      recentActivity: activity,
      users: userManagement,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { getOverview };
