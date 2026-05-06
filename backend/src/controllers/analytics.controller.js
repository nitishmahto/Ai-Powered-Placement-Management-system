const resumeAnalysisService = require('../services/resumeAnalysis.service');
const authService = require('../services/auth.service');

const getResumeHistory = async (req, res, next) => {
  try {
    const history = await resumeAnalysisService.getResumeHistory(req.user.id, 10);
    res.status(200).json(history);
  } catch (err) {
    next(err);
  }
};

const getTopCandidates = async (req, res, next) => {
  try {
    const limit = Math.max(1, Number(req.query.limit) || 5);
    const filter = String(req.query.role || '').trim().toLowerCase();
    const [latestAnalyses, students] = await Promise.all([
      resumeAnalysisService.getLatestAnalysesForAllUsers(limit * 4),
      authService.listUsers({ role: 'student' }),
    ]);

    const studentMap = new Map(students.map((student) => [String(student._id || student.id), student]));
    const candidates = latestAnalyses
      .map((analysis) => {
        const student = studentMap.get(String(analysis.userId));
        if (!student) return null;
        return {
          _id: String(student._id || student.id),
          name: student.name || student.username,
          university: student.university || '',
          degree: student.degree || '',
          targetRole: analysis.targetRole || 'General ATS Review',
          overallScore: Number(analysis.overallScore || 0),
          analysesRun: Number(analysis.analysesRun || 0),
          createdAt: analysis.createdAt,
        };
      })
      .filter(Boolean)
      .filter((candidate) => {
        if (!filter || filter === 'all') return true;
        const haystack = `${candidate.targetRole} ${candidate.degree}`.toLowerCase();
        return haystack.includes(filter);
      })
      .slice(0, limit);

    res.status(200).json({ candidates });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getResumeHistory,
  getTopCandidates,
};
