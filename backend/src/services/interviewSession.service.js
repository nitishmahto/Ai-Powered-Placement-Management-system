const crypto = require('crypto');
const mongoose = require('mongoose');
const InterviewSession = require('../models/InterviewSession.model');

const memoryInterviewSessions = new Map();
const isDbReady = () => mongoose.connection.readyState === 1;

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item || '').trim()).filter(Boolean);
}

function normalizeScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeRound(round = {}) {
  return {
    _id: String(round._id || crypto.randomUUID()),
    question: String(round.question || '').trim(),
    answer: String(round.answer || '').trim(),
    feedback: String(round.feedback || '').trim(),
    score: normalizeScore(round.score),
    askedAt: round.askedAt || new Date(),
    answeredAt: round.answeredAt || null,
  };
}

function normalizeSession(session = {}) {
  const rounds = Array.isArray(session.rounds) ? session.rounds.map(normalizeRound) : [];
  const answeredRounds = rounds.filter((round) => round.answer);
  const averageScore = answeredRounds.length
    ? Math.round(answeredRounds.reduce((sum, round) => sum + Number(round.score || 0), 0) / answeredRounds.length)
    : null;

  return {
    _id: String(session._id || ''),
    userId: String(session.user || session.userId || ''),
    userRole: String(session.userRole || 'student'),
    targetRole: String(session.targetRole || '').trim(),
    focus: String(session.focus || 'General Mix').trim(),
    durationMinutes: Number(session.durationMinutes || 15),
    specificSkills: normalizeStringArray(session.specificSkills),
    jobDescription: String(session.jobDescription || '').trim(),
    jobUrl: String(session.jobUrl || '').trim(),
    intro: String(session.intro || '').trim(),
    status: String(session.status || 'active').trim(),
    maxQuestions: Number(session.maxQuestions || rounds.length || 5),
    rounds,
    questionsAsked: rounds.length,
    answeredCount: answeredRounds.length,
    latestQuestion: rounds.length ? rounds[rounds.length - 1].question : '',
    latestFeedback: answeredRounds.length ? answeredRounds[answeredRounds.length - 1].feedback : '',
    averageScore,
    finalScore: normalizeScore(session.finalScore),
    strengths: normalizeStringArray(session.strengths),
    improvements: normalizeStringArray(session.improvements),
    summary: String(session.summary || '').trim(),
    createdAt: session.createdAt || new Date(),
    updatedAt: session.updatedAt || session.createdAt || new Date(),
  };
}

function getMemoryBucket(userId) {
  return memoryInterviewSessions.get(String(userId)) || [];
}

function setMemoryBucket(userId, sessions) {
  memoryInterviewSessions.set(String(userId), sessions);
}

async function createInterviewSession({
  userId,
  userRole,
  targetRole,
  focus,
  durationMinutes,
  specificSkills,
  jobDescription,
  jobUrl,
  maxQuestions,
  intro,
  firstQuestion,
}) {
  if (isDbReady()) {
    const doc = await InterviewSession.create({
      user: userId,
      userRole,
      targetRole,
      focus,
      durationMinutes,
      specificSkills,
      jobDescription,
      jobUrl,
      maxQuestions,
      intro,
      status: 'active',
      rounds: [{
        question: firstQuestion,
        askedAt: new Date(),
      }],
    });
    return normalizeSession(doc.toObject());
  }

  const entry = normalizeSession({
    _id: crypto.randomUUID(),
    userId,
    userRole,
    targetRole,
    focus,
    durationMinutes,
    specificSkills,
    jobDescription,
    jobUrl,
    maxQuestions,
    intro,
    status: 'active',
    rounds: [{
      _id: crypto.randomUUID(),
      question: firstQuestion,
      askedAt: new Date(),
    }],
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const bucket = getMemoryBucket(userId);
  bucket.unshift(entry);
  setMemoryBucket(userId, bucket.slice(0, 20));
  return entry;
}

async function getInterviewSessionById(sessionId, userId) {
  if (isDbReady()) {
    const doc = await InterviewSession.findOne({ _id: sessionId, user: userId });
    if (!doc) throw Object.assign(new Error('Interview session not found'), { status: 404 });
    return normalizeSession(doc.toObject());
  }

  const bucket = getMemoryBucket(userId);
  const session = bucket.find((entry) => String(entry._id) === String(sessionId));
  if (!session) throw Object.assign(new Error('Interview session not found'), { status: 404 });
  return normalizeSession(session);
}

async function saveInterviewAnswer({
  sessionId,
  userId,
  answer,
  feedback,
  score,
  nextQuestion,
  shouldEnd,
  finalSummary,
  strengths,
  improvements,
  finalScore,
}) {
  if (isDbReady()) {
    const doc = await InterviewSession.findOne({ _id: sessionId, user: userId });
    if (!doc) throw Object.assign(new Error('Interview session not found'), { status: 404 });
    if (doc.status !== 'active') throw Object.assign(new Error('Interview session is already completed'), { status: 400 });
    if (!doc.rounds.length) throw Object.assign(new Error('Interview session has no active question'), { status: 400 });

    const currentRound = doc.rounds[doc.rounds.length - 1];
    currentRound.answer = String(answer || '').trim();
    currentRound.feedback = String(feedback || '').trim();
    currentRound.score = normalizeScore(score);
    currentRound.answeredAt = new Date();

    if (shouldEnd) {
      doc.status = 'completed';
      doc.summary = String(finalSummary || '').trim();
      doc.strengths = normalizeStringArray(strengths);
      doc.improvements = normalizeStringArray(improvements);
      doc.finalScore = normalizeScore(finalScore);
    } else if (String(nextQuestion || '').trim()) {
      doc.rounds.push({
        question: String(nextQuestion).trim(),
        askedAt: new Date(),
      });
    }

    await doc.save();
    return normalizeSession(doc.toObject());
  }

  const bucket = getMemoryBucket(userId);
  const sessionIndex = bucket.findIndex((entry) => String(entry._id) === String(sessionId));
  if (sessionIndex === -1) throw Object.assign(new Error('Interview session not found'), { status: 404 });

  const session = normalizeSession(bucket[sessionIndex]);
  if (session.status !== 'active') throw Object.assign(new Error('Interview session is already completed'), { status: 400 });
  if (!session.rounds.length) throw Object.assign(new Error('Interview session has no active question'), { status: 400 });

  const currentRound = session.rounds[session.rounds.length - 1];
  currentRound.answer = String(answer || '').trim();
  currentRound.feedback = String(feedback || '').trim();
  currentRound.score = normalizeScore(score);
  currentRound.answeredAt = new Date();

  if (shouldEnd) {
    session.status = 'completed';
    session.summary = String(finalSummary || '').trim();
    session.strengths = normalizeStringArray(strengths);
    session.improvements = normalizeStringArray(improvements);
    session.finalScore = normalizeScore(finalScore);
  } else if (String(nextQuestion || '').trim()) {
    session.rounds.push(normalizeRound({
      question: String(nextQuestion).trim(),
      askedAt: new Date(),
    }));
  }

  session.updatedAt = new Date();
  bucket[sessionIndex] = normalizeSession(session);
  setMemoryBucket(userId, bucket);
  return bucket[sessionIndex];
}

async function finishInterviewSession({
  sessionId,
  userId,
  finalSummary,
  strengths,
  improvements,
  finalScore,
}) {
  if (isDbReady()) {
    const doc = await InterviewSession.findOne({ _id: sessionId, user: userId });
    if (!doc) throw Object.assign(new Error('Interview session not found'), { status: 404 });

    doc.status = 'completed';
    doc.summary = String(finalSummary || '').trim();
    doc.strengths = normalizeStringArray(strengths);
    doc.improvements = normalizeStringArray(improvements);
    doc.finalScore = normalizeScore(finalScore);
    await doc.save();
    return normalizeSession(doc.toObject());
  }

  const bucket = getMemoryBucket(userId);
  const sessionIndex = bucket.findIndex((entry) => String(entry._id) === String(sessionId));
  if (sessionIndex === -1) throw Object.assign(new Error('Interview session not found'), { status: 404 });

  const session = normalizeSession(bucket[sessionIndex]);
  session.status = 'completed';
  session.summary = String(finalSummary || '').trim();
  session.strengths = normalizeStringArray(strengths);
  session.improvements = normalizeStringArray(improvements);
  session.finalScore = normalizeScore(finalScore);
  session.updatedAt = new Date();
  bucket[sessionIndex] = normalizeSession(session);
  setMemoryBucket(userId, bucket);
  return bucket[sessionIndex];
}

async function listInterviewSessions(userId, limit = 10) {
  const safeLimit = Math.max(1, Number(limit) || 10);

  if (isDbReady()) {
    const docs = await InterviewSession.find({ user: userId })
      .sort({ status: 1, updatedAt: -1, createdAt: -1 })
      .limit(safeLimit)
      .lean();

    return docs.map((doc) => normalizeSession(doc));
  }

  return getMemoryBucket(userId)
    .map((entry) => normalizeSession(entry))
    .sort((a, b) => {
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (a.status !== 'active' && b.status === 'active') return 1;
      return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
    })
    .slice(0, safeLimit);
}

module.exports = {
  createInterviewSession,
  getInterviewSessionById,
  saveInterviewAnswer,
  finishInterviewSession,
  listInterviewSessions,
};
