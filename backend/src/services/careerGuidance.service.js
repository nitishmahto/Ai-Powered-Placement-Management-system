const crypto = require('crypto');
const mongoose = require('mongoose');
const CareerGuidanceSession = require('../models/CareerGuidanceSession.model');

const memoryCareerGuidanceSessions = new Map();
const isDbReady = () => mongoose.connection.readyState === 1;

function normalizeText(value) {
  return String(value || '').trim();
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => normalizeText(item))
    .filter(Boolean);
}

function normalizeCareerPath(item = {}) {
  return {
    title: normalizeText(item.title),
    whyItFits: normalizeText(item.whyItFits),
    educationRoute: normalizeText(item.educationRoute),
    marketDemand: normalizeText(item.marketDemand),
    futureOutlook: normalizeText(item.futureOutlook),
    salaryRange: normalizeText(item.salaryRange),
    nextStep: normalizeText(item.nextStep),
  };
}

function normalizeMarketPulse(item = {}) {
  return {
    career: normalizeText(item.career),
    demandLevel: normalizeText(item.demandLevel),
    futureOutlook: normalizeText(item.futureOutlook),
    whyGrowing: normalizeText(item.whyGrowing),
  };
}

function normalizeRoadmapPhase(item = {}) {
  return {
    phase: normalizeText(item.phase),
    actions: normalizeStringArray(item.actions),
  };
}

function normalizeDecisionBreakdown(value = {}) {
  return {
    title: normalizeText(value.title),
    summary: normalizeText(value.summary),
    blocks: Array.isArray(value.blocks)
      ? value.blocks
        .map((block) => ({
          label: normalizeText(block?.label),
          items: normalizeStringArray(block?.items),
        }))
        .filter((block) => block.label)
      : [],
  };
}

function normalizeStoredSession(entry = {}) {
  return {
    _id: String(entry._id || ''),
    userId: String(entry.user || entry.userId || ''),
    educationStage: normalizeText(entry.educationStage),
    favoriteSubjects: normalizeStringArray(entry.favoriteSubjects),
    interests: normalizeStringArray(entry.interests),
    strengths: normalizeStringArray(entry.strengths),
    goals: normalizeText(entry.goals),
    workStyle: normalizeText(entry.workStyle),
    budget: normalizeText(entry.budget),
    notes: normalizeText(entry.notes),
    profileSummary: normalizeText(entry.profileSummary),
    bestMatchHeadline: normalizeText(entry.bestMatchHeadline),
    recommendedPaths: Array.isArray(entry.recommendedPaths)
      ? entry.recommendedPaths.map(normalizeCareerPath).filter((item) => item.title)
      : [],
    marketPulse: Array.isArray(entry.marketPulse)
      ? entry.marketPulse.map(normalizeMarketPulse).filter((item) => item.career)
      : [],
    roadmap: Array.isArray(entry.roadmap)
      ? entry.roadmap.map(normalizeRoadmapPhase).filter((item) => item.phase)
      : [],
    nextActions: normalizeStringArray(entry.nextActions),
    avoidMistakes: normalizeStringArray(entry.avoidMistakes),
    prioritySkills: normalizeStringArray(entry.prioritySkills),
    realityCheck: normalizeText(entry.realityCheck),
    decisionBreakdown: normalizeDecisionBreakdown(entry.decisionBreakdown),
    createdAt: entry.createdAt || new Date(),
    updatedAt: entry.updatedAt || entry.createdAt || new Date(),
  };
}

async function saveCareerGuidanceSession(payload = {}) {
  const normalized = normalizeStoredSession({
    _id: payload._id,
    userId: payload.userId,
    educationStage: payload.educationStage,
    favoriteSubjects: payload.favoriteSubjects,
    interests: payload.interests,
    strengths: payload.strengths,
    goals: payload.goals,
    workStyle: payload.workStyle,
    budget: payload.budget,
    notes: payload.notes,
    profileSummary: payload.guidance?.profileSummary,
    bestMatchHeadline: payload.guidance?.bestMatchHeadline,
    recommendedPaths: payload.guidance?.recommendedPaths,
    marketPulse: payload.guidance?.marketPulse,
    roadmap: payload.guidance?.roadmap,
    nextActions: payload.guidance?.nextActions,
    avoidMistakes: payload.guidance?.avoidMistakes,
    prioritySkills: payload.guidance?.prioritySkills,
    realityCheck: payload.guidance?.realityCheck,
    decisionBreakdown: payload.guidance?.decisionBreakdown,
    createdAt: payload.createdAt || new Date(),
    updatedAt: payload.updatedAt || new Date(),
  });

  if (isDbReady()) {
    const doc = await CareerGuidanceSession.create({
      user: payload.userId,
      educationStage: normalized.educationStage,
      favoriteSubjects: normalized.favoriteSubjects,
      interests: normalized.interests,
      strengths: normalized.strengths,
      goals: normalized.goals,
      workStyle: normalized.workStyle,
      budget: normalized.budget,
      notes: normalized.notes,
      profileSummary: normalized.profileSummary,
      bestMatchHeadline: normalized.bestMatchHeadline,
      recommendedPaths: normalized.recommendedPaths,
      marketPulse: normalized.marketPulse,
      roadmap: normalized.roadmap,
      nextActions: normalized.nextActions,
      avoidMistakes: normalized.avoidMistakes,
      prioritySkills: normalized.prioritySkills,
      realityCheck: normalized.realityCheck,
      decisionBreakdown: normalized.decisionBreakdown,
    });

    return normalizeStoredSession({
      _id: doc._id,
      user: doc.user,
      educationStage: doc.educationStage,
      favoriteSubjects: doc.favoriteSubjects,
      interests: doc.interests,
      strengths: doc.strengths,
      goals: doc.goals,
      workStyle: doc.workStyle,
      budget: doc.budget,
      notes: doc.notes,
      profileSummary: doc.profileSummary,
      bestMatchHeadline: doc.bestMatchHeadline,
      recommendedPaths: doc.recommendedPaths,
      marketPulse: doc.marketPulse,
      roadmap: doc.roadmap,
      nextActions: doc.nextActions,
      avoidMistakes: doc.avoidMistakes,
      prioritySkills: doc.prioritySkills,
      realityCheck: doc.realityCheck,
      decisionBreakdown: doc.decisionBreakdown,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
  }

  const entry = {
    ...normalized,
    _id: crypto.randomUUID(),
    userId: String(payload.userId || ''),
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const bucket = memoryCareerGuidanceSessions.get(String(payload.userId || '')) || [];
  bucket.unshift(entry);
  memoryCareerGuidanceSessions.set(String(payload.userId || ''), bucket.slice(0, 12));
  return normalizeStoredSession(entry);
}

async function listCareerGuidanceSessions(userId, limit = 8) {
  const safeLimit = Math.max(1, Number(limit) || 8);
  const normalizedUserId = String(userId || '').trim();
  if (!normalizedUserId) return [];

  if (isDbReady()) {
    const docs = await CareerGuidanceSession.find({ user: normalizedUserId })
      .sort({ createdAt: -1 })
      .limit(safeLimit)
      .lean();

    return docs.map((doc) => normalizeStoredSession({
      _id: doc._id,
      user: doc.user,
      educationStage: doc.educationStage,
      favoriteSubjects: doc.favoriteSubjects,
      interests: doc.interests,
      strengths: doc.strengths,
      goals: doc.goals,
      workStyle: doc.workStyle,
      budget: doc.budget,
      notes: doc.notes,
      profileSummary: doc.profileSummary,
      bestMatchHeadline: doc.bestMatchHeadline,
      recommendedPaths: doc.recommendedPaths,
      marketPulse: doc.marketPulse,
      roadmap: doc.roadmap,
      nextActions: doc.nextActions,
      avoidMistakes: doc.avoidMistakes,
      prioritySkills: doc.prioritySkills,
      realityCheck: doc.realityCheck,
      decisionBreakdown: doc.decisionBreakdown,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    }));
  }

  const bucket = memoryCareerGuidanceSessions.get(normalizedUserId) || [];
  return bucket.slice(0, safeLimit).map((entry) => normalizeStoredSession(entry));
}

async function getCareerGuidanceSessionById(sessionId, userId) {
  const normalizedSessionId = String(sessionId || '').trim();
  const normalizedUserId = String(userId || '').trim();
  if (!normalizedSessionId || !normalizedUserId) {
    throw Object.assign(new Error('Career guidance session not found'), { status: 404 });
  }

  if (isDbReady()) {
    const doc = await CareerGuidanceSession.findOne({ _id: normalizedSessionId, user: normalizedUserId }).lean();
    if (!doc) {
      throw Object.assign(new Error('Career guidance session not found'), { status: 404 });
    }

    return normalizeStoredSession({
      _id: doc._id,
      user: doc.user,
      educationStage: doc.educationStage,
      favoriteSubjects: doc.favoriteSubjects,
      interests: doc.interests,
      strengths: doc.strengths,
      goals: doc.goals,
      workStyle: doc.workStyle,
      budget: doc.budget,
      notes: doc.notes,
      profileSummary: doc.profileSummary,
      bestMatchHeadline: doc.bestMatchHeadline,
      recommendedPaths: doc.recommendedPaths,
      marketPulse: doc.marketPulse,
      roadmap: doc.roadmap,
      nextActions: doc.nextActions,
      avoidMistakes: doc.avoidMistakes,
      prioritySkills: doc.prioritySkills,
      realityCheck: doc.realityCheck,
      decisionBreakdown: doc.decisionBreakdown,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    });
  }

  const bucket = memoryCareerGuidanceSessions.get(normalizedUserId) || [];
  const match = bucket.find((entry) => String(entry._id) === normalizedSessionId);
  if (!match) {
    throw Object.assign(new Error('Career guidance session not found'), { status: 404 });
  }

  return normalizeStoredSession(match);
}

module.exports = {
  saveCareerGuidanceSession,
  listCareerGuidanceSessions,
  getCareerGuidanceSessionById,
};
