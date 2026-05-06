const crypto = require('crypto');
const mongoose = require('mongoose');
const ResumeAnalysis = require('../models/ResumeAnalysis.model');

const memoryResumeAnalyses = new Map();
const isDbReady = () => mongoose.connection.readyState === 1;

function normalizeStoredAnalysis(entry = {}) {
  return {
    _id: String(entry._id || ''),
    userId: String(entry.user || entry.userId || ''),
    overallScore: Number(entry.overallScore || 0),
    keywordScore: Number(entry.keywordScore || 0),
    formatScore: Number(entry.formatScore || 0),
    experienceScore: Number(entry.experienceScore || 0),
    skillsScore: Number(entry.skillsScore || 0),
    createdAt: entry.createdAt || new Date(),
    matchedSkills: Array.isArray(entry.matchedSkills) ? entry.matchedSkills : [],
    missingSkills: Array.isArray(entry.missingSkills) ? entry.missingSkills : [],
    suggestions: Array.isArray(entry.suggestions) ? entry.suggestions : [],
    summary: String(entry.summary || '').trim(),
    targetRole: String(entry.targetRole || '').trim(),
  };
}

async function saveResumeAnalysis({ userId, resumeText, targetRole, analysis }) {
  if (isDbReady()) {
    const doc = await ResumeAnalysis.create({
      user: userId,
      resumeText,
      targetRole,
      ...analysis,
    });
    return normalizeStoredAnalysis({
      _id: doc._id,
      user: doc.user,
      overallScore: doc.overallScore,
      keywordScore: doc.keywordScore,
      formatScore: doc.formatScore,
      experienceScore: doc.experienceScore,
      skillsScore: doc.skillsScore,
      createdAt: doc.createdAt,
      matchedSkills: doc.matchedSkills,
      missingSkills: doc.missingSkills,
      suggestions: doc.suggestions,
      summary: doc.summary,
      targetRole: doc.targetRole,
    });
  }

  const entry = normalizeStoredAnalysis({
    _id: crypto.randomUUID(),
    userId,
    createdAt: new Date(),
    targetRole,
    ...analysis,
  });
  entry.resumeText = resumeText;

  const bucket = memoryResumeAnalyses.get(String(userId)) || [];
  bucket.push(entry);
  memoryResumeAnalyses.set(String(userId), bucket.slice(-25));
  return entry;
}

async function getResumeHistory(userId, limit = 10) {
  const safeLimit = Math.max(1, Number(limit) || 10);

  if (isDbReady()) {
    const docs = await ResumeAnalysis.find({ user: userId })
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .select('overallScore keywordScore formatScore experienceScore skillsScore createdAt matchedSkills missingSkills suggestions summary targetRole')
      .lean();

    return docs
      .reverse()
      .map((doc) => normalizeStoredAnalysis({
        _id: doc._id,
        user: userId,
        overallScore: doc.overallScore,
        keywordScore: doc.keywordScore,
        formatScore: doc.formatScore,
        experienceScore: doc.experienceScore,
        skillsScore: doc.skillsScore,
        createdAt: doc.createdAt,
        matchedSkills: doc.matchedSkills,
        missingSkills: doc.missingSkills,
        suggestions: doc.suggestions,
        summary: doc.summary,
        targetRole: doc.targetRole,
      }));
  }

  const bucket = memoryResumeAnalyses.get(String(userId)) || [];
  return bucket.slice(-safeLimit).map((entry) => normalizeStoredAnalysis(entry));
}

async function getLatestAnalysesForAllUsers(limit = 10) {
  const safeLimit = Math.max(1, Number(limit) || 10);

  if (isDbReady()) {
    const docs = await ResumeAnalysis.aggregate([
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$user',
          latestAnalysis: { $first: '$$ROOT' },
          analysesRun: { $sum: 1 },
        },
      },
      { $sort: { 'latestAnalysis.overallScore': -1, 'latestAnalysis.createdAt': -1 } },
      { $limit: safeLimit },
    ]);

    return docs.map((entry) => ({
      ...normalizeStoredAnalysis({
        _id: entry.latestAnalysis._id,
        user: entry._id,
        overallScore: entry.latestAnalysis.overallScore,
        keywordScore: entry.latestAnalysis.keywordScore,
        formatScore: entry.latestAnalysis.formatScore,
        experienceScore: entry.latestAnalysis.experienceScore,
        skillsScore: entry.latestAnalysis.skillsScore,
        createdAt: entry.latestAnalysis.createdAt,
        matchedSkills: entry.latestAnalysis.matchedSkills,
        missingSkills: entry.latestAnalysis.missingSkills,
        suggestions: entry.latestAnalysis.suggestions,
        summary: entry.latestAnalysis.summary,
        targetRole: entry.latestAnalysis.targetRole,
      }),
      analysesRun: Number(entry.analysesRun || 0),
    }));
  }

  const latestEntries = Array.from(memoryResumeAnalyses.entries()).map(([userId, entries]) => {
    const normalizedEntries = entries.map((entry) => normalizeStoredAnalysis(entry));
    const latest = normalizedEntries[normalizedEntries.length - 1];
    return latest ? { ...latest, userId, analysesRun: normalizedEntries.length } : null;
  }).filter(Boolean);

  return latestEntries
    .sort((a, b) => Number(b.overallScore || 0) - Number(a.overallScore || 0) || new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, safeLimit);
}

async function getRecentAnalyses(limit = 10) {
  const safeLimit = Math.max(1, Number(limit) || 10);

  if (isDbReady()) {
    const docs = await ResumeAnalysis.find({})
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .select('user overallScore createdAt targetRole')
      .lean();

    return docs.map((doc) => ({
      userId: String(doc.user),
      overallScore: Number(doc.overallScore || 0),
      createdAt: doc.createdAt,
      targetRole: String(doc.targetRole || '').trim(),
    }));
  }

  return Array.from(memoryResumeAnalyses.entries())
    .flatMap(([userId, entries]) => entries.map((entry) => ({
      userId,
      overallScore: Number(entry.overallScore || 0),
      createdAt: entry.createdAt,
      targetRole: String(entry.targetRole || '').trim(),
    })))
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
    .slice(0, safeLimit);
}

async function getLatestAnalysesByUserIds(userIds = []) {
  const ids = [...new Set((userIds || []).map((id) => String(id || '').trim()).filter(Boolean))];
  if (!ids.length) return {};

  if (isDbReady()) {
    const objectIds = ids
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (!objectIds.length) return {};

    const docs = await ResumeAnalysis.aggregate([
      { $match: { user: { $in: objectIds } } },
      { $sort: { createdAt: -1 } },
      {
        $group: {
          _id: '$user',
          latestAnalysis: { $first: '$$ROOT' },
          analysesRun: { $sum: 1 },
        },
      },
    ]);

    return docs.reduce((acc, entry) => {
      const latest = entry.latestAnalysis || {};
      acc[String(entry._id)] = {
        ...normalizeStoredAnalysis({
          _id: latest._id,
          user: entry._id,
          overallScore: latest.overallScore,
          keywordScore: latest.keywordScore,
          formatScore: latest.formatScore,
          experienceScore: latest.experienceScore,
          skillsScore: latest.skillsScore,
          createdAt: latest.createdAt,
          matchedSkills: latest.matchedSkills,
          missingSkills: latest.missingSkills,
          suggestions: latest.suggestions,
          summary: latest.summary,
          targetRole: latest.targetRole,
        }),
        analysesRun: Number(entry.analysesRun || 0),
      };
      return acc;
    }, {});
  }

  return ids.reduce((acc, userId) => {
    const entries = (memoryResumeAnalyses.get(String(userId)) || []).map((entry) => normalizeStoredAnalysis(entry));
    const latest = entries[entries.length - 1];
    if (latest) {
      acc[String(userId)] = {
        ...latest,
        analysesRun: entries.length,
      };
    }
    return acc;
  }, {});
}

module.exports = {
  saveResumeAnalysis,
  getResumeHistory,
  getLatestAnalysesForAllUsers,
  getRecentAnalyses,
  getLatestAnalysesByUserIds,
};
