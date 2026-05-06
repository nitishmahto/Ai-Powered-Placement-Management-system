const resumeAnalysisService = require('../services/resumeAnalysis.service');
const interviewSessionService = require('../services/interviewSession.service');
const careerGuidanceService = require('../services/careerGuidance.service');
const authService = require('../services/auth.service');
const { OLLAMA_BASE_URL, OLLAMA_MODEL } = require('../config/env');

function stripCodeFences(text) {
  return String(text || '').replace(/```json|```/gi, '').trim();
}

function extractJsonObject(raw) {
  const cleaned = stripCodeFences(raw);

  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
      throw Object.assign(new Error('AI did not return valid JSON'), { status: 502 });
    }

    const candidate = cleaned.slice(firstBrace, lastBrace + 1);
    try {
      return JSON.parse(candidate);
    } catch (err) {
      throw Object.assign(new Error('AI returned malformed JSON'), { status: 502, cause: err });
    }
  }
}

function normalizeScore(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];

  return value
    .map((item) => {
      if (typeof item === 'string') return item.trim();
      if (item && typeof item === 'object') {
        const title = String(item.title || '').trim();
        const detail = String(item.detail || '').trim();
        return [title, detail].filter(Boolean).join(': ').trim();
      }
      return '';
    })
    .filter(Boolean);
}

function parseSkills(value) {
  if (Array.isArray(value)) return normalizeStringArray(value);
  return String(value || '')
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

const EDUCATION_STAGE_LABELS = {
  after_10th: 'After 10th',
  after_12th_science: 'After 12th Science',
  after_12th_commerce: 'After 12th Commerce',
  after_12th_arts: 'After 12th Arts/Humanities',
  diploma: 'Diploma / Polytechnic',
  undergraduate: 'Undergraduate',
  graduate: 'Graduate',
  other: 'Other Stage',
};

const CAREER_MARKET_SIGNALS = [
  {
    career: 'AI-enabled Software and App Development',
    demandLevel: 'High',
    futureOutlook: 'Strong long-term demand for people who can build with code plus AI tools.',
    salaryRange: 'Indicative India entry level: Rs 3.5L to 10L+, based on skill and city.',
    whyGrowing: 'Businesses across sectors need websites, apps, automation, and AI-assisted workflows.',
    fitStages: ['after_10th', 'after_12th_science', 'diploma', 'undergraduate', 'graduate'],
    routes: [
      'After 10th: choose a strong math/computer path or diploma in CS/IT.',
      'After 12th: BCA, BTech, or portfolio-based learning with internships.',
      'Build projects, GitHub work, and practical problem-solving skills early.',
    ],
    strengths: ['logic', 'math', 'problem solving', 'computers'],
    interests: ['coding', 'apps', 'technology', 'web development', 'software'],
  },
  {
    career: 'Data Analytics, Cybersecurity, and Cloud Support',
    demandLevel: 'High',
    futureOutlook: 'Growing because companies need better data use, secure systems, and cloud operations.',
    salaryRange: 'Indicative India entry level: Rs 3L to 8L+, depending on role and certifications.',
    whyGrowing: 'Data-driven decision making and cyber risk management are expanding in every industry.',
    fitStages: ['after_12th_science', 'after_12th_commerce', 'diploma', 'undergraduate', 'graduate'],
    routes: [
      'Start with Excel, SQL, Python basics, networking fundamentals, or cloud support foundations.',
      'Pair formal study with certifications and lab-based practice.',
      'Build mini dashboards, security labs, or support projects to prove skill.',
    ],
    strengths: ['analysis', 'attention to detail', 'logic', 'discipline'],
    interests: ['data', 'security', 'systems', 'cloud', 'analytics'],
  },
  {
    career: 'Healthcare and Allied Health Services',
    demandLevel: 'High',
    futureOutlook: 'Stable demand due to aging population, diagnostics growth, and preventive care.',
    salaryRange: 'Indicative India range varies widely by role, from technician pathways to licensed healthcare tracks.',
    whyGrowing: 'Hospitals, diagnostics, telehealth, and patient support services keep expanding.',
    fitStages: ['after_10th', 'after_12th_science', 'diploma', 'undergraduate', 'graduate'],
    routes: [
      'After 10th and 12th, evaluate science stream, paramedical diplomas, nursing, pharmacy, or allied health routes.',
      'Focus on accredited programs and hands-on clinical exposure.',
      'Choose roles that match patience, empathy, and discipline.',
    ],
    strengths: ['care', 'discipline', 'focus', 'patience'],
    interests: ['healthcare', 'biology', 'service', 'medical field', 'patient care'],
  },
  {
    career: 'Finance, Accounting, and Business Operations',
    demandLevel: 'High',
    futureOutlook: 'Consistent demand for roles that combine business discipline with digital tools.',
    salaryRange: 'Indicative India entry level: Rs 2.5L to 7L+, higher with CA/CMA/analytics mix.',
    whyGrowing: 'Every company needs accounting, compliance, operations, and financial planning talent.',
    fitStages: ['after_12th_commerce', 'undergraduate', 'graduate', 'other'],
    routes: [
      'After commerce, evaluate BCom, BBA, CA, CMA, CS, taxation, or business analytics routes.',
      'Learn Excel, Tally, communication, and basic data reporting alongside academics.',
      'Internships in finance ops or accounting teams improve placement chances.',
    ],
    strengths: ['numbers', 'discipline', 'organization', 'business thinking'],
    interests: ['finance', 'accounting', 'business', 'commerce', 'operations'],
  },
  {
    career: 'Digital Marketing, Content, Sales, and E-commerce',
    demandLevel: 'High',
    futureOutlook: 'Strong because brands need digital growth, performance marketing, and online sales talent.',
    salaryRange: 'Indicative India entry level: Rs 2.5L to 7L+, with faster upside through results and freelancing.',
    whyGrowing: 'Online customer acquisition, creator economy, and social commerce keep creating demand.',
    fitStages: ['after_10th', 'after_12th_commerce', 'after_12th_arts', 'undergraduate', 'graduate'],
    routes: [
      'Begin with communication, content creation, campaign basics, and analytics tools.',
      'Build a small portfolio through internships, local business work, or personal projects.',
      'Sales plus digital skills can create fast job-ready pathways.',
    ],
    strengths: ['communication', 'creativity', 'persuasion', 'consistency'],
    interests: ['marketing', 'content', 'social media', 'sales', 'e-commerce'],
  },
  {
    career: 'UI/UX Design, Product Support, and Creative Tech',
    demandLevel: 'Emerging',
    futureOutlook: 'Good future for people who mix design sense with digital product thinking.',
    salaryRange: 'Indicative India entry level: Rs 3L to 8L+, often portfolio dependent.',
    whyGrowing: 'Companies want better user experience, product onboarding, and digital design quality.',
    fitStages: ['after_10th', 'after_12th_arts', 'after_12th_science', 'diploma', 'undergraduate', 'graduate'],
    routes: [
      'Start with visual design basics, Figma, user research, and portfolio building.',
      'Pair creative work with practical problem solving and communication.',
      'Internships, freelance work, and case studies matter a lot here.',
    ],
    strengths: ['creativity', 'observation', 'communication', 'problem solving'],
    interests: ['design', 'products', 'user experience', 'creativity', 'digital tools'],
  },
  {
    career: 'Skilled Trades, EV Service, Automation, and Technician Roles',
    demandLevel: 'High',
    futureOutlook: 'Strong for students who want practical, employable skills and faster entry to work.',
    salaryRange: 'Indicative India range depends on specialization, location, and field experience.',
    whyGrowing: 'EV maintenance, solar, electrical systems, automation, and industrial services need trained technicians.',
    fitStages: ['after_10th', 'after_12th_science', 'diploma', 'other'],
    routes: [
      'After 10th, consider ITI, polytechnic, electrical, mechanical, EV, or industrial automation tracks.',
      'Choose recognized institutes with workshop exposure and apprenticeship pathways.',
      'Hands-on practice is more important than only theory in this path.',
    ],
    strengths: ['hands-on work', 'discipline', 'mechanical interest', 'practical problem solving'],
    interests: ['machines', 'electronics', 'repair', 'automation', 'ev'],
  },
  {
    career: 'Logistics, Supply Chain, and Operations Coordination',
    demandLevel: 'Medium',
    futureOutlook: 'Steady demand as commerce, warehousing, and distribution networks grow.',
    salaryRange: 'Indicative India entry level: Rs 2.5L to 6L+, with growth through execution and management skill.',
    whyGrowing: 'Retail, manufacturing, e-commerce, and transport ecosystems need organized operations talent.',
    fitStages: ['after_12th_commerce', 'after_12th_arts', 'diploma', 'undergraduate', 'graduate'],
    routes: [
      'Start with communication, spreadsheets, coordination skills, and process discipline.',
      'Commerce, operations, warehouse, and supply chain certifications can help.',
      'This path suits students who are organized, dependable, and execution-focused.',
    ],
    strengths: ['organization', 'coordination', 'discipline', 'execution'],
    interests: ['operations', 'logistics', 'supply chain', 'management', 'planning'],
  },
];

function deriveInterviewQuestionCount(durationMinutes) {
  const safeDuration = Math.max(5, Number(durationMinutes) || 15);
  if (safeDuration <= 5) return 3;
  if (safeDuration <= 10) return 4;
  if (safeDuration <= 15) return 5;
  if (safeDuration <= 20) return 6;
  return Math.min(8, Math.round(safeDuration / 3));
}

function trimPromptText(value, maxLength = 800) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return `${text.slice(0, maxLength)}...`;
}

function buildInterviewContext(session = {}) {
  const skills = Array.isArray(session.specificSkills) && session.specificSkills.length
    ? session.specificSkills.join(', ')
    : 'Not specified';

  return [
    `Candidate role target: ${session.targetRole || 'General role'}`,
    `Interview focus: ${session.focus || 'General Mix'}`,
    `Planned duration: ${session.durationMinutes || 15} minutes`,
    `Specific skills: ${skills}`,
    session.jobDescription ? `Job description:\n${trimPromptText(session.jobDescription, 900)}` : 'Job description: Not provided',
    session.jobUrl ? `Job posting URL: ${session.jobUrl}` : 'Job posting URL: Not provided',
  ].join('\n');
}

function buildInterviewTranscript(rounds = [], intro = '', options = {}) {
  const {
    maxRounds = rounds.length,
    introLimit = 220,
    questionLimit = 260,
    answerLimit = 320,
    feedbackLimit = 220,
  } = options;
  const blocks = [];
  if (intro) blocks.push(`Interviewer intro: ${trimPromptText(intro, introLimit)}`);

  const selectedRounds = rounds.slice(-Math.max(1, maxRounds));
  const roundOffset = rounds.length - selectedRounds.length;

  selectedRounds.forEach((round, index) => {
    const roundNumber = roundOffset + index + 1;
    blocks.push(`Question ${roundNumber}: ${trimPromptText(round.question || '', questionLimit)}`);
    if (round.answer) blocks.push(`Candidate answer ${roundNumber}: ${trimPromptText(round.answer, answerLimit)}`);
    if (round.feedback) blocks.push(`Interviewer feedback ${roundNumber}: ${trimPromptText(round.feedback, feedbackLimit)}`);
  });

  return blocks.join('\n');
}

function buildBulletReply(title, bullets = [], closing = '') {
  return [
    title,
    '',
    ...bullets.map((bullet) => `- ${bullet}`),
    ...(closing ? ['', closing] : []),
  ].join('\n').trim();
}

function buildStudentChatFallback(message) {
  const text = String(message || '').trim().toLowerCase();

  if (/^(hi|hello|hey|hii|hola)\b/.test(text)) {
    return 'Hi! I can still help with resume tips, interview prep, job search planning, and skill improvement. Tell me your target role or ask a specific question.';
  }

  if (/resume|cv|ats|summary|experience|project/.test(text)) {
    return buildBulletReply(
      'Here is a quick resume improvement checklist:',
      [
        'Match your headline and summary to the exact role you want.',
        'Turn responsibilities into measurable achievements with numbers.',
        'Keep strong keywords for skills, tools, projects, and internships.',
        'Remove weak filler lines and keep each bullet short and results-focused.',
      ],
      'If you share your target role, I can suggest stronger resume bullet points.',
    );
  }

  if (/interview|hr round|technical|behavioral|tell me about yourself/.test(text)) {
    return buildBulletReply(
      'Here is a fast interview prep plan:',
      [
        'Prepare a 60-second introduction covering role, strengths, and recent work.',
        'Use the STAR method for behavioral questions.',
        'Revise 3 to 5 role-specific concepts, tools, or projects you can explain clearly.',
        'End with thoughtful questions about the team, role expectations, and growth.',
      ],
      'If you want, I can also help you draft an answer for "Tell me about yourself."',
    );
  }

  if (/job|apply|application|linkedin|naukri|internship|placement/.test(text)) {
    return buildBulletReply(
      'Here is a practical job search approach:',
      [
        'Target a small list of roles instead of applying everywhere.',
        'Customize your resume keywords for each application.',
        'Build proof with 2 to 3 strong projects, portfolio items, or case studies.',
        'Track applications, follow up politely, and keep improving based on rejections.',
      ],
      'Share your target job title and I can help you with a more specific plan.',
    );
  }

  if (/skill|roadmap|learn|course|improve|upskill|gap/.test(text)) {
    return buildBulletReply(
      'Here is a simple skill-building roadmap:',
      [
        'Choose one target role and list the top 8 to 10 required skills.',
        'Split them into fundamentals, tools, and portfolio-ready tasks.',
        'Study in short cycles and build one practical project after each cycle.',
        'Show proof publicly through GitHub, LinkedIn posts, or a portfolio.',
      ],
      'Tell me the role you are aiming for and I can suggest the next skills to focus on.',
    );
  }

  return buildBulletReply(
    'I can still help even without the live local model right now:',
    [
      'Resume improvement and ATS-friendly suggestions',
      'Interview preparation and strong answer structure',
      'Job search planning and application strategy',
      'Skill-gap analysis for your target role',
    ],
    'Ask a specific question like "How do I improve my Java developer resume?" and I will guide you.',
  );
}

function buildRecruiterChatFallback(message) {
  const text = String(message || '').trim().toLowerCase();

  if (/job description|jd|hiring post|role description/.test(text)) {
    return buildBulletReply(
      'Here is a strong job description structure:',
      [
        'Start with the role purpose and top business outcome.',
        'List the 5 to 7 must-have skills separately from nice-to-have skills.',
        'Use clear responsibilities written in action language.',
        'Add salary range, work mode, location, and interview process if possible.',
      ],
      'If you share the role name, I can help draft a cleaner JD outline.',
    );
  }

  if (/candidate|screen|shortlist|evaluate|interview/.test(text)) {
    return buildBulletReply(
      'Here is a practical candidate screening checklist:',
      [
        'Check role-match evidence before counting total years of experience.',
        'Look for measurable impact, not only task lists.',
        'Verify tools, domain exposure, and project ownership.',
        'Use one consistent scorecard across all candidates to reduce bias.',
      ],
      'If you want, I can also suggest interview questions for a specific role.',
    );
  }

  return buildBulletReply(
    'I can still support your recruiting workflow right now:',
    [
      'Write clearer job descriptions',
      'Create candidate screening checklists',
      'Draft interview questions by role',
      'Improve hiring communication and follow-ups',
    ],
    'Tell me the role you are hiring for and I will tailor the guidance.',
  );
}

function shouldUseLocalChatFallback(error) {
  const status = Number(error?.status || 0);
  const message = String(error?.message || '').toLowerCase();

  return status >= 500
    || /ollama|local ai|127\.0\.0\.1:11434|localhost:11434/.test(message);
}

function buildLocalChatFallback(message, userRole = 'student') {
  if (String(userRole || '').toLowerCase() === 'company') {
    return buildRecruiterChatFallback(message);
  }

  return buildStudentChatFallback(message);
}

function normalizeAnalysis(raw = {}) {
  return {
    overallScore: normalizeScore(raw.overallScore),
    keywordScore: normalizeScore(raw.keywordScore),
    formatScore: normalizeScore(raw.formatScore),
    experienceScore: normalizeScore(raw.experienceScore),
    skillsScore: normalizeScore(raw.skillsScore),
    matchedSkills: normalizeStringArray(raw.matchedSkills),
    missingSkills: normalizeStringArray(raw.missingSkills),
    suggestions: normalizeStringArray(raw.suggestions),
    summary: String(raw.summary || '').trim(),
  };
}

function normalizeDemandLevel(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'high') return 'High';
  if (normalized === 'emerging') return 'Emerging';
  return 'Medium';
}

function normalizeCareerPath(value = {}) {
  return {
    title: String(value.title || value.career || '').trim(),
    whyItFits: String(value.whyItFits || value.reason || '').trim(),
    educationRoute: String(value.educationRoute || value.route || '').trim(),
    marketDemand: normalizeDemandLevel(value.marketDemand),
    futureOutlook: String(value.futureOutlook || '').trim(),
    salaryRange: String(value.salaryRange || '').trim(),
    nextStep: String(value.nextStep || '').trim(),
  };
}

function normalizeMarketPulse(value = {}) {
  return {
    career: String(value.career || value.title || '').trim(),
    demandLevel: normalizeDemandLevel(value.demandLevel || value.marketDemand),
    futureOutlook: String(value.futureOutlook || '').trim(),
    whyGrowing: String(value.whyGrowing || value.reason || '').trim(),
  };
}

function normalizeRoadmapPhase(value = {}) {
  return {
    phase: String(value.phase || value.title || '').trim(),
    actions: normalizeStringArray(value.actions).slice(0, 4),
  };
}

function normalizeDecisionBreakdown(value = {}) {
  return {
    title: String(value.title || '').trim(),
    summary: String(value.summary || '').trim(),
    blocks: Array.isArray(value.blocks)
      ? value.blocks
        .map((block) => ({
          label: String(block?.label || '').trim(),
          items: normalizeStringArray(block?.items).slice(0, 5),
        }))
        .filter((block) => block.label)
      : [],
  };
}

function normalizeCareerGuidance(raw = {}) {
  const recommendedPaths = Array.isArray(raw.recommendedPaths)
    ? raw.recommendedPaths.map(normalizeCareerPath).filter((item) => item.title)
    : [];
  const marketPulse = Array.isArray(raw.marketPulse)
    ? raw.marketPulse.map(normalizeMarketPulse).filter((item) => item.career)
    : [];
  const roadmap = Array.isArray(raw.roadmap)
    ? raw.roadmap.map(normalizeRoadmapPhase).filter((item) => item.phase)
    : [];
  const decisionBreakdown = normalizeDecisionBreakdown(raw.decisionBreakdown);

  const fallbackHeadline = recommendedPaths[0]?.title
    ? `Best current fit: ${recommendedPaths[0].title}`
    : 'Explore market-aligned paths that match your stage and strengths.';

  return {
    profileSummary: String(raw.profileSummary || '').trim(),
    bestMatchHeadline: String(raw.bestMatchHeadline || fallbackHeadline).trim(),
    recommendedPaths: recommendedPaths.slice(0, 3),
    marketPulse: marketPulse.slice(0, 4),
    roadmap: roadmap.slice(0, 3),
    nextActions: normalizeStringArray(raw.nextActions).slice(0, 6),
    avoidMistakes: normalizeStringArray(raw.avoidMistakes).slice(0, 6),
    prioritySkills: normalizeStringArray(raw.prioritySkills).slice(0, 10),
    realityCheck: String(raw.realityCheck || '').trim(),
    decisionBreakdown,
  };
}

function getEducationStageLabel(stage) {
  return EDUCATION_STAGE_LABELS[String(stage || '').trim()] || 'Current Stage';
}

function buildCareerGuidanceContext(payload = {}) {
  return [
    `Education stage: ${getEducationStageLabel(payload.educationStage)}`,
    `Favorite subjects: ${payload.favoriteSubjects.length ? payload.favoriteSubjects.join(', ') : 'Not provided'}`,
    `Interests: ${payload.interests.length ? payload.interests.join(', ') : 'Not provided'}`,
    `Strengths: ${payload.strengths.length ? payload.strengths.join(', ') : 'Not provided'}`,
    `Career goals: ${payload.goals || 'Not provided'}`,
    `Preferred work style: ${payload.workStyle || 'Not provided'}`,
    `Budget or constraints: ${payload.budget || 'Not provided'}`,
    `Extra notes: ${payload.notes || 'Not provided'}`,
  ].join('\n');
}

function buildCareerMarketReference() {
  return CAREER_MARKET_SIGNALS.map((item, index) => {
    const fitStages = item.fitStages.map((stage) => getEducationStageLabel(stage)).join(', ');
    return [
      `${index + 1}. ${item.career}`,
      `Demand level: ${item.demandLevel}`,
      `Future outlook: ${item.futureOutlook}`,
      `Indicative salary range: ${item.salaryRange}`,
      `Why growing: ${item.whyGrowing}`,
      `Good fit stages: ${fitStages}`,
      `Typical routes: ${item.routes.join(' | ')}`,
      `Best-fit strengths: ${item.strengths.join(', ')}`,
      `Best-fit interests: ${item.interests.join(', ')}`,
    ].join('\n');
  }).join('\n\n');
}

function buildCareerProfileText(payload = {}) {
  return [
    getEducationStageLabel(payload.educationStage),
    ...(payload.favoriteSubjects || []),
    ...(payload.interests || []),
    ...(payload.strengths || []),
    payload.goals || '',
    payload.workStyle || '',
    payload.budget || '',
    payload.notes || '',
  ]
    .join(' | ')
    .toLowerCase();
}

const CAREER_THEME_RULES = {
  tech_build: {
    subjects: ['math', 'maths', 'physics', 'computer', 'computer science', 'informatics'],
    interests: ['web developer', 'web development', 'software developer', 'software engineering', 'app developer', 'app development', 'frontend', 'backend', 'full stack', 'fullstack', 'programming', 'coding', 'developer', 'website', 'react', 'javascript', 'python', 'java'],
    strengths: ['technical learning', 'logical', 'logic', 'problem solving', 'analytical', 'discipline', 'debug', 'code review'],
    goals: ['software', 'developer', 'web', 'app', 'technology', 'technical career', 'future demand', 'growth', 'it'],
    workStyles: ['analytical', 'technical'],
    budget: ['low cost', 'degree', 'returns are strong', 'scholarship'],
    notes: ['project', 'portfolio', 'github', 'internship'],
    directRoles: ['web developer', 'software developer', 'frontend', 'backend', 'full stack', 'fullstack', 'app developer', 'programmer'],
  },
  data_security: {
    subjects: ['math', 'maths', 'computer', 'computer science', 'statistics'],
    interests: ['data', 'analytics', 'data analyst', 'cybersecurity', 'cyber security', 'cloud', 'network', 'security', 'sql', 'python', 'systems'],
    strengths: ['analysis', 'attention to detail', 'analytical', 'logic', 'discipline', 'problem solving'],
    goals: ['analytics', 'cybersecurity', 'cloud', 'secure systems', 'data career', 'future demand', 'growth'],
    workStyles: ['analytical', 'technical'],
    budget: ['degree', 'returns are strong', 'scholarship'],
    notes: ['certification', 'lab', 'sql', 'excel', 'python'],
    directRoles: ['data analyst', 'cybersecurity', 'cyber security', 'cloud engineer', 'security analyst', 'data analytics'],
  },
  healthcare_care: {
    subjects: ['biology', 'science', 'chemistry', 'health'],
    interests: ['healthcare', 'medical', 'patient care', 'biology', 'nursing', 'allied health', 'doctor', 'care'],
    strengths: ['patience', 'care', 'discipline', 'focus', 'empathy', 'service'],
    goals: ['healthcare', 'medical', 'stable career', 'service', 'patient care'],
    workStyles: ['people focused', 'service'],
    budget: ['scholarship', 'degree', 'government backed'],
    notes: ['hospital', 'patient', 'clinic', 'paramedical'],
    directRoles: ['nurse', 'medical', 'healthcare', 'patient care', 'allied health'],
  },
  finance_business: {
    subjects: ['accountancy', 'accounts', 'economics', 'business', 'commerce', 'math', 'maths'],
    interests: ['finance', 'accounting', 'business', 'commerce', 'operations', 'tax', 'audit'],
    strengths: ['numbers', 'organization', 'discipline', 'attention to detail', 'business thinking'],
    goals: ['finance', 'accounting', 'business', 'stable career', 'ca', 'cma', 'operations'],
    workStyles: ['business', 'management', 'analytical'],
    budget: ['degree', 'returns are strong', 'scholarship'],
    notes: ['excel', 'tally', 'compliance', 'taxation'],
    directRoles: ['accountant', 'finance', 'business analyst', 'ca', 'cma'],
  },
  digital_growth: {
    subjects: ['english', 'business', 'commerce', 'media'],
    interests: ['marketing', 'content', 'social media', 'sales', 'e commerce', 'ecommerce', 'branding', 'influencer'],
    strengths: ['communication', 'creativity', 'persuasion', 'consistency', 'speaking', 'writing'],
    goals: ['marketing', 'sales', 'content', 'online business', 'freelancing', 'growth'],
    workStyles: ['creative', 'communication', 'people focused', 'business'],
    budget: ['low cost', 'faster employability'],
    notes: ['campaign', 'portfolio', 'instagram', 'youtube', 'seo'],
    directRoles: ['digital marketing', 'content creator', 'sales', 'social media', 'influencer marketing'],
  },
  design_product: {
    subjects: ['arts', 'design', 'english', 'computer'],
    interests: ['ui ux', 'ui/ux', 'design', 'user experience', 'figma', 'product design', 'creative tech', 'visual design'],
    strengths: ['creativity', 'observation', 'visual thinking', 'communication', 'empathy'],
    goals: ['design', 'ui ux', 'product', 'creative career', 'portfolio'],
    workStyles: ['creative', 'communication'],
    budget: ['degree', 'low cost'],
    notes: ['portfolio', 'case study', 'figma', 'design'],
    directRoles: ['ui ux', 'ui/ux', 'designer', 'product designer', 'graphic designer'],
  },
  trades_automation: {
    subjects: ['physics', 'math', 'maths', 'electronics', 'electrical', 'mechanical'],
    interests: ['automation', 'robotics', 'machines', 'electronics', 'repair', 'ev', 'electrical', 'mechanical', 'technician'],
    strengths: ['hands on', 'discipline', 'practical', 'problem solving', 'mechanical interest'],
    goals: ['quick job', 'technical field', 'automation', 'ev', 'practical career'],
    workStyles: ['hands on', 'technical'],
    budget: ['low cost', 'faster employability', 'government backed'],
    notes: ['iti', 'polytechnic', 'apprenticeship', 'workshop'],
    directRoles: ['technician', 'robotics', 'electrical', 'mechanical', 'automation', 'ev'],
  },
  logistics_ops: {
    subjects: ['commerce', 'business', 'economics', 'math', 'maths'],
    interests: ['operations', 'logistics', 'supply chain', 'management', 'planning', 'coordination'],
    strengths: ['organization', 'coordination', 'discipline', 'execution', 'planning'],
    goals: ['operations', 'logistics', 'management', 'stable job'],
    workStyles: ['business', 'management', 'people focused'],
    budget: ['low cost', 'faster employability', 'degree'],
    notes: ['warehouse', 'excel', 'coordination', 'process'],
    directRoles: ['operations', 'logistics', 'supply chain', 'coordinator'],
  },
};

const CAREER_MARKET_2025 = {
  tech_build: {
    marketScore: 9,
    trendNote: 'Current 2025 market signal: software/application development remains one of the strongest growth areas, and India skills data also highlights code review and problem-solving as rising skills.',
  },
  data_security: {
    marketScore: 8,
    trendNote: 'Current 2025 market signal: AI, big data, cloud, and cybersecurity continue to rank among the fastest-rising technical areas.',
  },
  healthcare_care: {
    marketScore: 7,
    trendNote: 'Current 2025 market signal: care and allied-health roles remain resilient because patient support and healthcare delivery keep growing.',
  },
  finance_business: {
    marketScore: 6,
    trendNote: 'Current 2025 market signal: finance and business operations stay stable, but digital reporting and analytical tools matter more now.',
  },
  digital_growth: {
    marketScore: 6,
    trendNote: 'Current 2025 market signal: India is seeing growth in digital and influencer-led marketing roles, but execution and measurable results matter a lot.',
  },
  design_product: {
    marketScore: 4,
    trendNote: 'Current 2025 market signal: product and UX work still matter, but pure design is not the safest default recommendation unless your inputs strongly point to design.',
  },
  trades_automation: {
    marketScore: 8,
    trendNote: 'Current 2025 market signal: robotics, mechanical, power systems, EV, and automation-linked technical roles are growing strongly in India.',
  },
  logistics_ops: {
    marketScore: 5,
    trendNote: 'Current 2025 market signal: operations roles remain steady where coordination, execution, and process discipline are strong.',
  },
};

function normalizeSearchText(value = '') {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function includesPattern(text = '', pattern = '') {
  const source = normalizeSearchText(text);
  const target = normalizeSearchText(pattern);
  if (!source || !target) return false;
  return ` ${source} `.includes(` ${target} `);
}

function collectMatchedValues(values = [], patterns = []) {
  return [...new Set((values || [])
    .map((value) => String(value || '').trim())
    .filter((value) => value && (patterns || []).some((pattern) => includesPattern(value, pattern))))];
}

function collectMatchedPatterns(text = '', patterns = []) {
  return [...new Set((patterns || [])
    .map((pattern) => String(pattern || '').trim())
    .filter((pattern) => pattern && includesPattern(text, pattern)))];
}

function joinNaturalList(items = []) {
  const clean = (items || []).map((item) => String(item || '').trim()).filter(Boolean);
  if (!clean.length) return '';
  if (clean.length === 1) return clean[0];
  if (clean.length === 2) return `${clean[0]} and ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')}, and ${clean[clean.length - 1]}`;
}

function getSignalThemeConfig(signal = {}) {
  const career = String(signal.career || '').toLowerCase();

  if (career.includes('software')) return { primaryTheme: 'tech_build', secondaryThemes: ['data_security'], quickStartFriendly: true };
  if (career.includes('data analytics') || career.includes('cybersecurity') || career.includes('cloud')) return { primaryTheme: 'data_security', secondaryThemes: ['tech_build'], quickStartFriendly: false };
  if (career.includes('healthcare')) return { primaryTheme: 'healthcare_care', secondaryThemes: ['trades_automation'], quickStartFriendly: false };
  if (career.includes('finance')) return { primaryTheme: 'finance_business', secondaryThemes: ['logistics_ops'], quickStartFriendly: false };
  if (career.includes('marketing')) return { primaryTheme: 'digital_growth', secondaryThemes: ['design_product'], quickStartFriendly: true };
  if (career.includes('design')) return { primaryTheme: 'design_product', secondaryThemes: ['digital_growth'], quickStartFriendly: false };
  if (career.includes('trades') || career.includes('technician')) return { primaryTheme: 'trades_automation', secondaryThemes: ['tech_build'], quickStartFriendly: true };
  if (career.includes('logistics') || career.includes('operations')) return { primaryTheme: 'logistics_ops', secondaryThemes: ['finance_business'], quickStartFriendly: true };

  return { primaryTheme: 'tech_build', secondaryThemes: [], quickStartFriendly: false };
}

function evaluateThemeFit(themeKey = '', payload = {}) {
  const rules = CAREER_THEME_RULES[themeKey] || {};
  const goalText = [payload.goals, payload.notes].filter(Boolean).join(' | ');
  const directIntentText = [...(payload.interests || []), payload.goals || '', payload.notes || ''].join(' | ');
  const matches = {
    subjects: collectMatchedValues(payload.favoriteSubjects, rules.subjects),
    interests: collectMatchedValues(payload.interests, rules.interests),
    strengths: collectMatchedValues(payload.strengths, rules.strengths),
    goals: collectMatchedPatterns(goalText, rules.goals),
    workStyle: collectMatchedPatterns(payload.workStyle, rules.workStyles),
    budget: collectMatchedPatterns(payload.budget, rules.budget),
    notes: collectMatchedPatterns(payload.notes, rules.notes),
    directRoles: collectMatchedPatterns(directIntentText, rules.directRoles),
  };

  const directIntentScore = matches.directRoles.length
    ? 14 + (Math.min(2, matches.directRoles.length) * 3)
    : 0;

  const score = Math.min(12, matches.subjects.length * 4)
    + Math.min(20, matches.interests.length * 8)
    + Math.min(15, matches.strengths.length * 5)
    + Math.min(10, matches.goals.length * 4)
    + Math.min(8, matches.workStyle.length * 4)
    + Math.min(4, matches.budget.length * 2)
    + Math.min(4, matches.notes.length * 2)
    + directIntentScore;

  return {
    themeKey,
    matches,
    score,
    directIntentScore,
  };
}

function getThemeEvaluations(payload = {}) {
  return Object.keys(CAREER_THEME_RULES).reduce((acc, themeKey) => {
    acc[themeKey] = evaluateThemeFit(themeKey, payload);
    return acc;
  }, {});
}

function getDemandPriorityBoost(themeKey = '', payload = {}, quickStartFriendly = false) {
  const market = CAREER_MARKET_2025[themeKey] || { marketScore: 5, trendNote: '' };
  const sourceText = buildCareerProfileText(payload);
  const wantsDemand = /(future|growth|demand|scope|stable|market|salary|package|long term)/.test(sourceText);
  const wantsQuickStart = /(job|placement|employability|quick|jaldi|fast|faster)/.test(sourceText);

  let score = wantsDemand ? market.marketScore : Math.round(market.marketScore * 0.35);
  if (wantsQuickStart && quickStartFriendly) score += 2;
  return score;
}

function getCareerMismatchPenalty(themeEvaluations = {}, primaryTheme = '') {
  const primary = themeEvaluations[primaryTheme] || { score: 0, directIntentScore: 0 };
  const strongestDirectIntent = Object.values(themeEvaluations)
    .sort((a, b) => Number(b.directIntentScore || 0) - Number(a.directIntentScore || 0))[0] || null;
  const strongestOverall = Object.values(themeEvaluations)
    .sort((a, b) => Number(b.score || 0) - Number(a.score || 0))[0] || null;

  let penalty = 0;

  if (strongestDirectIntent && strongestDirectIntent.directIntentScore > 0 && strongestDirectIntent.themeKey !== primaryTheme && !primary.directIntentScore) {
    penalty += 14;
  }

  if (strongestOverall && strongestOverall.themeKey !== primaryTheme && Number(strongestOverall.score || 0) - Number(primary.score || 0) >= 12) {
    penalty += 8;
  }

  return penalty;
}

function scoreCareerSignal(signal = {}, payload = {}, themeEvaluations = getThemeEvaluations(payload)) {
  const themeConfig = getSignalThemeConfig(signal);
  const primary = themeEvaluations[themeConfig.primaryTheme] || { score: 0, matches: {}, directIntentScore: 0 };
  const secondaryScore = (themeConfig.secondaryThemes || []).reduce((total, themeKey) => {
    return total + ((themeEvaluations[themeKey]?.score || 0) * 0.35);
  }, 0);
  const stageScore = signal.fitStages?.includes(payload.educationStage) ? 16 : -6;
  const demandBoost = getDemandPriorityBoost(themeConfig.primaryTheme, payload, themeConfig.quickStartFriendly);
  const mismatchPenalty = getCareerMismatchPenalty(themeEvaluations, themeConfig.primaryTheme);
  const demandLevelBoost = signal.demandLevel === 'High' ? 2 : signal.demandLevel === 'Emerging' ? 0 : 1;
  const market = CAREER_MARKET_2025[themeConfig.primaryTheme] || { trendNote: '', marketScore: 5 };

  return {
    ...signal,
    score: stageScore + (primary.score * 1.2) + secondaryScore + demandBoost + demandLevelBoost - mismatchPenalty,
    scoreDetails: {
      primaryTheme: themeConfig.primaryTheme,
      primaryMatch: primary,
      secondaryThemes: themeConfig.secondaryThemes || [],
      market,
      mismatchPenalty,
    },
  };
}

function getRankedCareerSignals(payload = {}) {
  const themeEvaluations = getThemeEvaluations(payload);
  return CAREER_MARKET_SIGNALS
    .map((signal) => scoreCareerSignal(signal, payload, themeEvaluations))
    .sort((a, b) => Number(b.score || 0) - Number(a.score || 0) || (a.demandLevel === 'High' ? -1 : 1));
}

function pickStageRoute(signal = {}, stage = '') {
  const routes = Array.isArray(signal.routes) ? signal.routes : [];
  if (!routes.length) return '';

  if (stage === 'after_10th') {
    return routes.find((route) => /after 10th/i.test(route)) || routes[0];
  }

  if (String(stage).startsWith('after_12th')) {
    return routes.find((route) => /after 12th/i.test(route)) || routes[0];
  }

  if (stage === 'diploma') {
    return routes.find((route) => /diploma|polytechnic|apprenticeship/i.test(route)) || routes[0];
  }

  return routes[routes.length - 1] || routes[0];
}

function getSignalPrioritySkills(signal = {}) {
  const career = String(signal.career || '').toLowerCase();

  if (career.includes('software')) return ['Computer fundamentals', 'Basic coding', 'Problem solving', 'Project portfolio'];
  if (career.includes('data analytics')) return ['Excel and spreadsheets', 'SQL basics', 'Data interpretation', 'Communication'];
  if (career.includes('cybersecurity')) return ['Networking basics', 'System fundamentals', 'Security awareness', 'Documentation'];
  if (career.includes('healthcare')) return ['Discipline', 'Patient communication', 'Biology basics', 'Practical training'];
  if (career.includes('finance')) return ['Excel', 'Accounting basics', 'Business communication', 'Attention to detail'];
  if (career.includes('marketing')) return ['Communication', 'Content creation', 'Analytics basics', 'Consistency'];
  if (career.includes('design')) return ['Visual thinking', 'Figma basics', 'User observation', 'Portfolio work'];
  if (career.includes('trades') || career.includes('technician')) return ['Hands-on practice', 'Safety basics', 'Tool familiarity', 'Discipline'];
  if (career.includes('logistics') || career.includes('operations')) return ['Organization', 'Spreadsheet usage', 'Coordination', 'Process discipline'];

  return ['Communication', 'Digital skills', 'Discipline', 'Consistency'];
}

function buildSignalEvidencePhrases(signal = {}) {
  const matches = signal.scoreDetails?.primaryMatch?.matches || {};
  const reasons = [];

  if (matches.subjects?.length) {
    reasons.push(`subjects ${joinNaturalList(matches.subjects.slice(0, 3))} strong base dete hain`);
  }

  if (matches.directRoles?.length) {
    reasons.push(`tumne direct role intent ${joinNaturalList(matches.directRoles.slice(0, 2))} jaisa mention kiya hai`);
  } else if (matches.interests?.length) {
    reasons.push(`interests ${joinNaturalList(matches.interests.slice(0, 2))} is path se align karte hain`);
  }

  if (matches.strengths?.length) {
    reasons.push(`strengths ${joinNaturalList(matches.strengths.slice(0, 2))} is direction me useful hain`);
  }

  if (matches.workStyle?.length) {
    reasons.push(`preferred work style ${joinNaturalList(matches.workStyle.slice(0, 1))} ke close hai`);
  }

  if (matches.goals?.length) {
    reasons.push('career goal me future growth aur stability ka signal milta hai');
  }

  return reasons.slice(0, 4);
}

function buildDecisionBreakdown(payload = {}, signal = {}) {
  const matches = signal.scoreDetails?.primaryMatch?.matches || {};
  const stageLabel = getEducationStageLabel(payload.educationStage);
  const blocks = [];

  if (matches.directRoles?.length) {
    blocks.push({
      label: 'Role Intent',
      items: [
        `Tumne direct role intent ke roop me ${joinNaturalList(matches.directRoles.slice(0, 3))} mention kiya, isliye system ne sabse pehle usi direction ko priority di.`,
      ],
    });
  }

  if (matches.subjects?.length) {
    blocks.push({
      label: 'Favorite Subjects',
      items: [
        `${joinNaturalList(matches.subjects.slice(0, 3))} is path ke liye strong academic base dete hain.`,
      ],
    });
  }

  if (matches.interests?.length) {
    blocks.push({
      label: 'Interests',
      items: [
        `${joinNaturalList(matches.interests.slice(0, 3))} wale interests is direction ke real work se closely match karte hain.`,
      ],
    });
  }

  if (matches.strengths?.length) {
    blocks.push({
      label: 'Strengths',
      items: [
        `${joinNaturalList(matches.strengths.slice(0, 3))} jaisi strengths is path me execution aur growth dono me help karti hain.`,
      ],
    });
  }

  if (matches.goals?.length) {
    blocks.push({
      label: 'Career Goal',
      items: [
        'Tumhare goal me future demand, growth, ya stable technical direction ka clear signal mila.',
      ],
    });
  }

  if (matches.workStyle?.length) {
    blocks.push({
      label: 'Work Style',
      items: [
        `${payload.workStyle || joinNaturalList(matches.workStyle.slice(0, 2))} is path ke day-to-day working pattern ke saath align karta hai.`,
      ],
    });
  }

  if (payload.budget) {
    blocks.push({
      label: 'Budget / Constraint',
      items: [
        `${payload.budget} ko dekhte hue maine aise routes ko preference di jo realistic aur outcome-focused lagen.`,
      ],
    });
  }

  if (payload.notes) {
    blocks.push({
      label: 'Extra Notes',
      items: [
        `${payload.notes} ne recommendation ko aur narrow karne me help ki.`,
      ],
    });
  }

  blocks.push({
    label: 'Current Market Signal',
    items: [
      signal.scoreDetails?.market?.trendNote || `${signal.career || 'Selected path'} current market demand me relevant hai.`,
      `${stageLabel} stage ke liye maine wahi direction upar rakhi jisme profile match aur market trend dono strong nikle.`,
    ],
  });

  return {
    title: 'Why This Was Chosen',
    summary: `${signal.career || 'This career direction'} ko first isliye rakha gaya kyunki tumhare profile ke multiple points aur 2025 market trend ek hi direction me signal de rahe the.`,
    blocks: blocks.slice(0, 9),
  };
}

function buildPathFitReason(signal = {}, payload = {}) {
  const reasonBits = buildSignalEvidencePhrases(signal);
  const fitReason = reasonBits.length
    ? `This path fits because ${joinNaturalList(reasonBits)}.`
    : 'This path fits your current stage and offers a practical route forward.';
  const trendNote = signal.scoreDetails?.market?.trendNote || `It currently has ${String(signal.demandLevel || 'Medium').toLowerCase()} market demand.`;

  return `${fitReason} ${trendNote}`;
}

function buildPathNextStep(signal = {}, payload = {}) {
  const stageLabel = getEducationStageLabel(payload.educationStage);
  const firstSkill = getSignalPrioritySkills(signal)[0] || 'one foundation skill';
  return `${stageLabel} se start karte hue pehle ${firstSkill} par focus karo aur is path ke liye ek clear learning route choose karo.`;
}

function buildCareerRoadmap(selectedSignals = [], payload = {}) {
  const primary = selectedSignals[0] || {};
  const secondary = selectedSignals[1] || {};
  const primarySkills = getSignalPrioritySkills(primary).slice(0, 2);
  const secondaryTitle = secondary.career || 'another backup path';

  return [
    {
      phase: 'Next 30 Days',
      actions: [
        `Top 2 options shortlist karo: ${primary.career || 'primary path'} aur ${secondaryTitle}.`,
        `Parents ya mentor ke saath cost, duration, aur placement route compare karo.`,
        `Is week ${primarySkills[0] || 'foundation skill'} par start karo.`,
      ],
    },
    {
      phase: 'Next 3 to 6 Months',
      actions: [
        `${pickStageRoute(primary, payload.educationStage) || 'Ek clear course or stream decision finalize karo.'}`,
        `${primarySkills[1] || 'Communication'} aur practical exposure dono parallel build karo.`,
        'Ek small project, certification, ya practical proof-of-work banana start karo.',
      ],
    },
    {
      phase: 'Next 1 to 3 Years',
      actions: [
        `${primary.career || 'Chosen path'} me internship, apprenticeship, ya entry opportunity target karo.`,
        'Resume, portfolio, certificates, aur basic interview prep ready rakho.',
        'Har 6 mahine demand aur specialization direction review karo.',
      ],
    },
  ];
}

function buildCareerNextActions(selectedSignals = [], payload = {}) {
  const primary = selectedSignals[0] || {};
  const skills = getSignalPrioritySkills(primary).slice(0, 4);

  return [
    `Apne liye ek primary direction choose karo: ${primary.career || 'career path'}.`,
    `Next 7 days me ${skills[0] || 'foundation skill'} par start karo.`,
    'Course/college/diploma choose karne se pehle outcome aur practical exposure verify karo.',
    'Ek mentor, teacher, ya industry person se short guidance lo.',
    'Har month progress review karke path switch karne ki jaldi mat karo.',
  ];
}

function buildCareerAvoidMistakes(payload = {}) {
  const stage = String(payload.educationStage || '');
  const mistakes = [
    'Sirf doston ya pressure dekhkar stream/course mat choose karo.',
    'Course join karne se pehle cost, duration, aur job route compare karo.',
    'Sirf salary dekhkar interest aur capability ignore mat karo.',
    'Practical skills build kiye bina sirf degree par depend mat raho.',
  ];

  if (stage === 'after_10th') {
    mistakes.unshift('10th ke baad stream selection ko lightly mat lo; yahi aage ka base banata hai.');
  }

  if (String(stage).startsWith('after_12th')) {
    mistakes.unshift('12th ke baad random generic course mat lo bina skill plan ke.');
  }

  return mistakes.slice(0, 5);
}

function buildCareerRealityCheck(selectedSignals = []) {
  const primary = selectedSignals[0] || {};
  return `Reality check: ${primary.career || 'Strong careers'} me demand hai, lekin result tab aayega jab tum 6-12 months tak ek direction me consistently skill build karoge. Fast decision se zyada important steady execution hai.`;
}

function buildCareerProfileSummary(payload = {}, selectedSignals = []) {
  const stageLabel = getEducationStageLabel(payload.educationStage);
  const primary = selectedSignals[0] || {};
  const alternates = selectedSignals.slice(1, 3).map((item) => item.career).filter(Boolean);
  const evidence = buildSignalEvidencePhrases(primary);

  const primarySummary = primary.career
    ? `${primary.career} abhi sabse strong fit lag raha hai`
    : 'market-aligned direction abhi sabse strong fit lag raha hai';
  const evidenceSummary = evidence.length
    ? `kyunki ${joinNaturalList(evidence.slice(0, 3))}`
    : 'kyunki isme tumhare current stage aur market demand dono align ho rahe hain';
  const alternateSummary = alternates.length
    ? `Backup / adjacent options ke roop me ${joinNaturalList(alternates)} bhi relevant hain.`
    : '';

  return `${stageLabel} stage par maine favorite subjects, interests, strengths, goal, work style, aur budget ko alag-alag weigh kiya. ${primarySummary}, ${evidenceSummary}. ${alternateSummary}`.trim();
}

function buildCareerGuidancePlan(payload = {}) {
  const rankedSignals = getRankedCareerSignals(payload);
  const selectedSignals = rankedSignals.slice(0, 3);
  const marketPulseSignals = rankedSignals.slice(0, 4);
  const prioritySkills = [...new Set(selectedSignals.flatMap((signal) => getSignalPrioritySkills(signal)))].slice(0, 8);
  const decisionBreakdown = buildDecisionBreakdown(payload, selectedSignals[0] || {});

  return normalizeCareerGuidance({
    profileSummary: buildCareerProfileSummary(payload, selectedSignals),
    bestMatchHeadline: selectedSignals[0]?.career
      ? `Best current fit: ${selectedSignals[0].career}`
      : 'Best current fit: Market-aligned career path',
    recommendedPaths: selectedSignals.map((signal) => ({
      title: signal.career,
      whyItFits: buildPathFitReason(signal, payload),
      educationRoute: pickStageRoute(signal, payload.educationStage),
      marketDemand: signal.demandLevel,
      futureOutlook: signal.futureOutlook,
      salaryRange: signal.salaryRange,
      nextStep: buildPathNextStep(signal, payload),
    })),
    marketPulse: marketPulseSignals.map((signal) => ({
      career: signal.career,
      demandLevel: signal.demandLevel,
      futureOutlook: signal.futureOutlook,
      whyGrowing: [signal.whyGrowing, signal.scoreDetails?.market?.trendNote].filter(Boolean).join(' '),
    })),
    roadmap: buildCareerRoadmap(selectedSignals, payload),
    nextActions: buildCareerNextActions(selectedSignals, payload),
    avoidMistakes: buildCareerAvoidMistakes(payload),
    prioritySkills,
    realityCheck: buildCareerRealityCheck(selectedSignals),
    decisionBreakdown,
  });
}

const CAREER_PRESET_LIBRARY = {
  after_10th: {
    favoriteSubjects: 'Maths, Science, Computer',
    interests: 'coding, computers, problem solving',
    strengths: 'logical thinking, curiosity, consistency',
    goals: 'I have completed 10th and want a career with strong future demand and good growth.',
    workStyle: 'Analytical and technical work',
    budget: 'Need low-cost path with faster employability',
    helperText: 'After 10th preset loaded. Ab tum stream, diploma, aur skilling direction ko compare karke guidance generate kar sakte ho.',
  },
  after_12th_science: {
    favoriteSubjects: 'Physics, Maths, Computer Science',
    interests: 'technology, engineering, analytics',
    strengths: 'technical learning, discipline, problem solving',
    goals: 'I want a technical career path with strong demand and long-term growth.',
    workStyle: 'Analytical and technical work',
    budget: 'Can invest in a degree if returns are strong',
    helperText: '12th Science preset loaded. Isse engineering, software, data, healthcare type options better match honge.',
  },
  after_12th_commerce: {
    favoriteSubjects: 'Accountancy, Economics, Business Studies',
    interests: 'finance, business, operations',
    strengths: 'numbers, organization, communication',
    goals: 'I want a commerce-related career with stable demand and clear progression.',
    workStyle: 'Business and management work',
    budget: 'Can invest in a degree if returns are strong',
    helperText: '12th Commerce preset loaded. Finance, operations, business, aur analytics options compare karne ke liye ready ho.',
  },
  after_12th_arts: {
    favoriteSubjects: 'English, Political Science, Psychology',
    interests: 'communication, design, content, people-focused work',
    strengths: 'creativity, empathy, speaking, writing',
    goals: 'I want a practical path with future scope that matches creative and communication strengths.',
    workStyle: 'Creative and communication-heavy work',
    budget: 'Can invest in a degree if returns are strong',
    helperText: '12th Arts preset loaded. Design, content, support, people-facing aur digital career paths ab better explain honge.',
  },
};

function findCareerSignalByTitle(title = '') {
  const normalizedTitle = String(title || '').trim().toLowerCase();
  if (!normalizedTitle) return null;

  return CAREER_MARKET_SIGNALS.find((signal) => {
    const signalTitle = String(signal.career || '').trim().toLowerCase();
    return signalTitle === normalizedTitle || signalTitle.includes(normalizedTitle) || normalizedTitle.includes(signalTitle);
  }) || null;
}

function getCareerStudyTopics(signal = {}) {
  const career = String(signal.career || '').toLowerCase();
  if (career.includes('software')) return ['Computer fundamentals', 'Basic coding in JavaScript or Python', 'Problem solving practice', 'Project and portfolio building'];
  if (career.includes('data analytics') || career.includes('cybersecurity') || career.includes('cloud')) return ['Excel and spreadsheet analysis', 'SQL or Python basics', 'Networking / systems fundamentals', 'Lab practice and mini case studies'];
  if (career.includes('healthcare')) return ['Biology and science basics', 'Patient communication', 'Practical lab or clinical discipline', 'Course accreditation awareness'];
  if (career.includes('finance')) return ['Accounts and business basics', 'Excel / Tally / reporting tools', 'Communication and compliance understanding', 'Attention to detail'];
  if (career.includes('marketing')) return ['Content and communication', 'Campaign analytics', 'Basic design / social tools', 'Execution consistency'];
  if (career.includes('design')) return ['Visual thinking and design basics', 'Figma or interface design tools', 'User observation and research', 'Portfolio case studies'];
  if (career.includes('trades') || career.includes('technician')) return ['Tool handling and safety', 'Electrical / mechanical basics', 'Workshop practice', 'Apprenticeship exposure'];
  if (career.includes('logistics') || career.includes('operations')) return ['Spreadsheet and process tracking', 'Coordination and reporting', 'Communication skills', 'Execution discipline'];
  return ['Foundation subject clarity', 'Digital literacy', 'Communication', 'Consistent practice'];
}

function getCareerIndustries(signal = {}) {
  const career = String(signal.career || '').toLowerCase();
  if (career.includes('software')) return ['IT services companies', 'Startups', 'Product companies', 'Freelance / remote work'];
  if (career.includes('data analytics') || career.includes('cybersecurity') || career.includes('cloud')) return ['IT and SaaS firms', 'Banks and enterprises', 'Consulting teams', 'Operations and security centers'];
  if (career.includes('healthcare')) return ['Hospitals', 'Diagnostics centers', 'Allied health institutes', 'Telehealth and patient support'];
  if (career.includes('finance')) return ['Accounting firms', 'Banks and NBFCs', 'Corporate finance teams', 'Business operations'];
  if (career.includes('marketing')) return ['Agencies', 'E-commerce brands', 'Sales teams', 'Creator / freelance ecosystem'];
  if (career.includes('design')) return ['Digital product companies', 'Agencies', 'Service startups', 'Support and onboarding teams'];
  if (career.includes('trades') || career.includes('technician')) return ['Service centers', 'Industrial plants', 'EV / solar businesses', 'Apprenticeship employers'];
  if (career.includes('logistics') || career.includes('operations')) return ['E-commerce warehouses', 'Retail operations', 'Supply chain teams', 'Manufacturing operations'];
  return ['Private companies', 'Startups', 'Service roles', 'Growing digital businesses'];
}

function getCareerEntryRoles(signal = {}) {
  const career = String(signal.career || '').toLowerCase();
  if (career.includes('software')) return ['Trainee developer', 'Frontend / backend intern', 'App support trainee', 'Junior QA / implementation role'];
  if (career.includes('data analytics')) return ['Data analyst trainee', 'MIS executive', 'Junior SOC / support role', 'Cloud support associate'];
  if (career.includes('cybersecurity')) return ['Security operations trainee', 'IT support with security basics', 'Infrastructure support role'];
  if (career.includes('healthcare')) return ['Allied health assistant', 'Patient support role', 'Technician trainee', 'Clinical support staff'];
  if (career.includes('finance')) return ['Accounts assistant', 'Finance operations executive', 'Junior analyst', 'Tax / compliance trainee'];
  if (career.includes('marketing')) return ['Digital marketing intern', 'Content executive', 'Sales support', 'Social media associate'];
  if (career.includes('design')) return ['UI design intern', 'Product support associate', 'Content / creative assistant', 'User support role'];
  if (career.includes('trades') || career.includes('technician')) return ['Apprentice technician', 'Workshop trainee', 'Field support technician', 'Service assistant'];
  if (career.includes('logistics') || career.includes('operations')) return ['Operations coordinator', 'Warehouse executive', 'Process support role', 'Supply chain assistant'];
  return ['Trainee role', 'Internship', 'Support associate', 'Junior executive'];
}

function getCareerGrowthRoles(signal = {}) {
  const career = String(signal.career || '').toLowerCase();
  if (career.includes('software')) return ['Software engineer', 'Full-stack developer', 'AI-enabled app builder', 'Technical lead'];
  if (career.includes('data analytics') || career.includes('cybersecurity') || career.includes('cloud')) return ['Analyst', 'Security engineer', 'Cloud specialist', 'Solutions consultant'];
  if (career.includes('healthcare')) return ['Specialized technician', 'Nursing / paramedical growth role', 'Healthcare operations lead', 'Clinical coordinator'];
  if (career.includes('finance')) return ['Senior accountant', 'Analyst', 'Audit / compliance role', 'Finance manager track'];
  if (career.includes('marketing')) return ['Performance marketer', 'Brand / growth role', 'Sales manager track', 'Freelance consultant'];
  if (career.includes('design')) return ['UI/UX designer', 'Product support specialist', 'Design systems role', 'Product operations role'];
  if (career.includes('trades') || career.includes('technician')) return ['Senior technician', 'Supervisor', 'Specialized EV / automation role', 'Own service business'];
  if (career.includes('logistics') || career.includes('operations')) return ['Operations lead', 'Supply chain analyst', 'Process manager', 'Fulfillment manager'];
  return ['Specialist role', 'Senior executive role', 'Team lead', 'Manager track'];
}

function getCareerCautionPoints(signal = {}, session = {}) {
  const base = [
    'Sirf title dekhkar enter mat karo; course quality aur practical exposure verify karo.',
    'Theory ke saath real skill proof build karna zaroori hai.',
    'Market demand ko regular interval par review karte rehna chahiye.',
  ];

  if (String(session.educationStage || '') === 'after_10th') {
    base.unshift('10th ke baad stream ya diploma decision ko lightly mat lo; yahi future options define karega.');
  }

  if (String(signal.demandLevel || '').toLowerCase() === 'emerging') {
    base.push('Emerging fields me portfolio aur proof-of-work aur bhi important hota hai.');
  }

  return base.slice(0, 4);
}

function getCareerDemandDrivers(signal = {}, session = {}) {
  const stageLabel = getEducationStageLabel(session.educationStage);
  const industries = getCareerIndustries(signal);

  return [
    signal.whyGrowing || 'Is career me demand current market shifts ki wajah se build ho rahi hai.',
    `${stageLabel} stage se bhi is direction me entry possible hai agar basics aur route sahi choose kiya jaye.`,
    `${String(signal.demandLevel || 'Medium')} demand ka matlab yeh hai ki employers theory se zyada practical-ready candidates dekhte hain.`,
    ...industries.slice(0, 2).map((item) => `${item} me opportunities regularly create hoti hain.`),
  ].slice(0, 4);
}

function buildCareerTopicSummary(signal = {}, session = {}, topicType = 'path', focus = 'overview') {
  const base = `${signal.career} tumhare current stage ke liye ek practical option ho sakta hai, especially jab tum skill-building ko early start karte ho.`;

  if (topicType === 'market' && focus === 'why-demand') {
    return `${signal.career} me demand isliye grow kar rahi hai kyunki market ko aise log chahiye jo real work problems solve kar sakein. Isme sector growth, digital adoption, aur execution-ready talent ki need dono ka role hota hai.`;
  }

  if (topicType === 'market' && focus === 'future-scope') {
    return `${signal.career} ka future scope tab strong hota hai jab tum entry-level readiness ke saath specialization aur real proof-of-work build karte ho. Is direction me stable growth path aur multiple role options dono mil sakte hain.`;
  }

  if (focus === 'study-route') {
    return `${signal.career} ke liye course choose karna hi enough nahi hota; study route ke saath projects, labs, internships, ya portfolio bhi parallel banana padta hai. Isi combination se path practical banta hai.`;
  }

  if (focus === 'jobs-future') {
    return `${signal.career} me entry roles se start karke growth roles tak jane ke liye fundamentals, consistency, aur practical execution tino important hote hain. Future scope unhi students ke liye best hota hai jo skill + proof dono build karte hain.`;
  }

  return `${base} Is path me demand, learning route, aur growth tino ko saath dekhna zaroori hai.`;
}

function buildCareerTopicHeadline(signal = {}, topicType = 'path', focus = 'overview') {
  if (topicType === 'market' && focus === 'why-demand') {
    return `${signal.career}: why demand is growing`;
  }

  if (topicType === 'market' && focus === 'future-scope') {
    return `${signal.career}: future scope and jobs`;
  }

  if (focus === 'study-route') {
    return `${signal.career}: study route`;
  }

  if (focus === 'jobs-future') {
    return `${signal.career}: jobs and future`;
  }

  return `${signal.career}: detailed guidance`;
}

function getCareerDetailedSections(signal = {}, session = {}, focus = 'overview', topicType = 'path') {
  const studyTopics = getCareerStudyTopics(signal);
  const industries = getCareerIndustries(signal);
  const entryRoles = getCareerEntryRoles(signal);
  const growthRoles = getCareerGrowthRoles(signal);
  const route = pickStageRoute(signal, session.educationStage);
  const demandDrivers = getCareerDemandDrivers(signal, session);

  if (topicType === 'market' && focus === 'why-demand') {
    return [
      { heading: 'Demand Drivers', bullets: demandDrivers },
      { heading: 'Where Opportunities Exist', bullets: industries },
      { heading: 'What Employers Usually Expect', bullets: ['Foundation knowledge clear hona chahiye.', 'Basic tools ya domain exposure hona chahiye.', 'Practical output ya training ka proof helpful hota hai.'] },
    ];
  }

  if (focus === 'study-route') {
    return [
      { heading: 'Study Route', bullets: [route, 'Formal course ke saath hands-on practice parallel rakho.', 'Portfolio, lab work, ya projects ko early start karo.'] },
      { heading: 'What To Learn', bullets: studyTopics },
      { heading: 'Proof Of Skill', bullets: ['Mini project ya case study banao.', 'Certificates sirf tab lo jab practical output bhi dikha sako.', 'Mentor feedback ke saath regular improvement karo.'] },
    ];
  }

  if (focus === 'jobs-future' || focus === 'future-scope') {
    return [
      { heading: 'Entry Roles', bullets: entryRoles },
      { heading: 'Growth Path', bullets: growthRoles },
      { heading: 'Where Demand Comes From', bullets: industries },
    ];
  }

  return [
    { heading: 'Why This Topic Matters', bullets: [signal.whyGrowing || 'This topic has current market relevance.', signal.futureOutlook || 'Future outlook is stable.', signal.salaryRange || 'Salary depends on skill and city.'] },
    { heading: 'How To Enter', bullets: [route, 'Foundation skills pehle build karo, phir specialization choose karo.', 'Practical exposure bina wait kiye start karo.'] },
    { heading: 'What You Will Learn', bullets: studyTopics },
  ];
}

function getSkillDetailTemplate(skill = '') {
  const normalized = String(skill || '').trim().toLowerCase();

  if (normalized.includes('coding')) {
    return {
      summary: 'Basic coding tumhe software, automation, analytics, aur problem-solving roles me strong base deta hai.',
      sections: [
        { heading: 'Why It Matters', bullets: ['Logic build hota hai.', 'Projects banana possible hota hai.', 'Technical careers ke liye yeh foundation skill hai.'] },
        { heading: 'How To Start', bullets: ['Ek beginner language choose karo jaise Python ya JavaScript.', 'Daily 30-45 minutes practice karo.', 'Small problem solving aur mini project se start karo.'] },
        { heading: 'Proof Of Learning', bullets: ['GitHub repo banao.', 'Calculator, portfolio, ya basic automation project banao.', 'Consistency track karo.'] },
      ],
    };
  }

  if (normalized.includes('figma') || normalized.includes('visual')) {
    return {
      summary: 'Design-related skills UI/UX, content design, aur product support type paths me kaafi useful hote hain.',
      sections: [
        { heading: 'Why It Matters', bullets: ['Interface samajhna easy hota hai.', 'Portfolio-ready work create hota hai.', 'Creative field me entry easier hoti hai.'] },
        { heading: 'How To Start', bullets: ['Figma basics aur wireframes se start karo.', 'Existing apps ka redesign try karo.', 'User observation aur layout practice rakho.'] },
        { heading: 'Proof Of Learning', bullets: ['2-3 case studies banao.', 'Before/after redesign examples rakho.', 'Portfolio file ya Behance style collection banao.'] },
      ],
    };
  }

  if (normalized.includes('communication') || normalized.includes('content')) {
    return {
      summary: 'Communication aur content skills marketing, support, sales, operations, aur leadership sab jagah kaam aate hain.',
      sections: [
        { heading: 'Why It Matters', bullets: ['Interview aur client-facing roles me direct benefit milta hai.', 'Content, sales, support aur management tracks me useful hai.', 'Confidence aur clarity improve hoti hai.'] },
        { heading: 'How To Start', bullets: ['Daily short writing ya speaking practice rakho.', 'Simple presentations ya content samples banao.', 'English aur Hindi dono me clarity improve karo.'] },
        { heading: 'Proof Of Learning', bullets: ['Sample post, article, pitch, ya explainer video banao.', 'Feedback leke improve karo.', 'Real audience ke saath practice karo.'] },
      ],
    };
  }

  return {
    summary: `${skill} ek practical skill hai jo tumhari chosen direction me entry aur growth dono improve kar sakti hai.`,
    sections: [
      { heading: 'Why It Matters', bullets: ['Foundation strong hota hai.', 'Real work me direct use hota hai.', 'Employability improve hoti hai.'] },
      { heading: 'How To Start', bullets: [`${skill} ko weekly schedule me include karo.`, 'Beginner resources se start karo.', 'Practice + feedback loop banao.'] },
      { heading: 'Proof Of Learning', bullets: ['Mini project ya example create karo.', 'Resume/portfolio me add karne layak output banao.', 'Progress ko regularly review karo.'] },
    ],
  };
}

function buildCareerTopicDetail({ session = {}, topicType = '', topicTitle = '', focus = 'overview' } = {}) {
  const normalizedType = String(topicType || '').trim().toLowerCase();
  const normalizedTitle = String(topicTitle || '').trim();

  if (normalizedType === 'skill') {
    const template = getSkillDetailTemplate(normalizedTitle);
    return {
      topicTitle: normalizedTitle,
      topicType: 'skill',
      focus,
      headline: `${normalizedTitle}: detailed guidance`,
      summary: template.summary,
      sections: template.sections,
      nextSteps: [`Aaj se ${normalizedTitle} ke liye 20-30 minute daily practice start karo.`, 'Ek measurable output banao jo resume ya portfolio me dikh sake.', '7 din baad progress review karo.'],
      cautionPoints: ['Sirf theory ya videos par mat ruk jao.', 'Practical output ke bina skill ka impact kam rahega.', 'Consistency break mat hone do.'],
    };
  }

  if (normalizedType === 'roadmap') {
    const phase = (session.roadmap || []).find((item) => String(item.phase || '').trim().toLowerCase() === normalizedTitle.toLowerCase()) || { phase: normalizedTitle, actions: [] };
    return {
      topicTitle: phase.phase,
      topicType: 'roadmap',
      focus,
      headline: `${phase.phase}: detailed execution plan`,
      summary: `${phase.phase} ke andar focus execution aur discipline par rehna chahiye. Is phase ka goal random learning nahi, balki clear outcome build karna hai.`,
      sections: [
        { heading: 'What To Complete', bullets: phase.actions.length ? phase.actions : ['Phase actions not available yet.'] },
        { heading: 'How To Track Progress', bullets: ['Weekly checklist banao.', 'Ek mentor ya accountability partner rakho.', 'Har task ka output likho ya save karo.'] },
        { heading: 'What To Avoid', bullets: ['Too many courses ek saath mat lo.', 'Bina review ke blindly next step par mat badho.', 'Consistency lose mat karo.'] },
      ],
      nextSteps: phase.actions.length ? phase.actions.slice(0, 3) : ['Apna first action finalize karo.', 'Us action ke liye deadline set karo.'],
      cautionPoints: ['Checklist ko realistic rakho.', 'Perfect plan ka wait mat karo; start karo.', 'Progress evidence save karte raho.'],
    };
  }

  const signal = findCareerSignalByTitle(normalizedTitle);
  if (!signal) {
    return {
      topicTitle: normalizedTitle,
      topicType: normalizedType || 'detail',
      focus,
      headline: normalizedTitle || 'Topic detail',
      summary: 'Is topic ka exact reference guidance library me match nahi hua, lekin tum is direction ko course quality, skills, aur practical output ke basis par evaluate kar sakte ho.',
      sections: [
        { heading: 'Evaluation Checklist', bullets: ['Course route dekho', 'Skill demand dekho', 'Real job roles dekho'] },
        { heading: 'Next Steps', bullets: ['Mentor se baat karo', 'Current market roles search karo', 'Practical skill path identify karo'] },
      ],
      nextSteps: ['Apne selected topic ke liye actual course/job examples compare karo.'],
      cautionPoints: ['Sirf title se decision mat lo.'],
    };
  }

  return {
    topicTitle: signal.career,
    topicType: normalizedType || 'path',
    focus,
    headline: buildCareerTopicHeadline(signal, normalizedType || 'path', focus),
    summary: buildCareerTopicSummary(signal, session, normalizedType || 'path', focus),
    sections: getCareerDetailedSections(signal, session, focus, normalizedType || 'path'),
    nextSteps: buildCareerNextActions([signal], session).slice(0, 4),
    cautionPoints: getCareerCautionPoints(signal, session),
  };
}

function normalizeMessages(messages = []) {
  if (!Array.isArray(messages)) return [];

  return messages
    .filter((item) => item && ['system', 'user', 'assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim())
    .map((item) => ({
      role: item.role,
      content: item.content.trim(),
    }));
}

function getOllamaContent(messageContent) {
  if (typeof messageContent === 'string') return messageContent.trim();
  if (!Array.isArray(messageContent)) return '';

  return messageContent
    .map((part) => {
      if (typeof part === 'string') return part;
      if (part && typeof part.text === 'string') return part.text;
      return '';
    })
    .join('\n')
    .trim();
}

async function readApiError(response) {
  const payload = await response.text().catch(() => '');
  if (!payload) return 'Local AI request failed';

  try {
    const parsed = JSON.parse(payload);
    return parsed.error || parsed.message || parsed.details || payload;
  } catch (_) {
    return payload;
  }
}

function getOllamaEndpoints() {
  const configured = String(OLLAMA_BASE_URL || '').trim() || 'http://127.0.0.1:11434/api/chat';
  const endpoints = [configured];

  if (/localhost/i.test(configured)) {
    endpoints.push(configured.replace(/localhost/ig, '127.0.0.1'));
  }
  if (/127\.0\.0\.1/i.test(configured)) {
    endpoints.push(configured.replace(/127\.0\.0\.1/ig, 'localhost'));
  }

  return [...new Set(endpoints)];
}

async function callOllama({ systemPrompt, messages, maxTokens = 1024, format }) {
  const requestMessages = [
    ...(systemPrompt ? [{ role: 'system', content: String(systemPrompt).trim() }] : []),
    ...normalizeMessages(messages),
  ];

  const payload = JSON.stringify({
    model: OLLAMA_MODEL,
    stream: false,
    ...(format ? { format } : {}),
    messages: requestMessages,
    options: {
      temperature: 0.2,
      num_predict: maxTokens,
    },
  });

  const endpoints = getOllamaEndpoints();
  let response;
  let lastError = null;

  for (const endpoint of endpoints) {
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: payload,
      });

      if (response.ok) break;

      const message = await readApiError(response);
      lastError = Object.assign(new Error(message || 'Local AI request failed'), { status: response.status });
      response = null;
    } catch (err) {
      lastError = err;
      response = null;
    }
  }

  if (!response) {
    throw Object.assign(
      new Error(`Unable to reach Ollama. Tried: ${endpoints.join(', ')}. Make sure Ollama is running and model "${OLLAMA_MODEL}" is installed.`),
      { status: lastError?.status || 503, cause: lastError },
    );
  }

  if (!response.ok) {
    const message = await readApiError(response);
    throw Object.assign(new Error(message || 'Local AI request failed'), { status: response.status });
  }

  const data = await response.json().catch(() => ({}));
  if (data.error) {
    throw Object.assign(new Error(data.error), { status: 502 });
  }

  return getOllamaContent(data.message?.content);
}

const analyzeResume = async (req, res, next) => {
  try {
    const { resumeText, targetRole, jobDescription } = req.body;
    const normalizedResumeText = String(resumeText || '').trim();
    const normalizedTargetRole = String(targetRole || '').trim();
    const normalizedJobDescription = String(jobDescription || '').trim();

    if (!normalizedResumeText) {
      throw Object.assign(new Error('Resume text is required'), { status: 400 });
    }

    const system = `You are an expert ATS (Applicant Tracking System) resume analyzer.
Analyze the resume carefully for ATS quality, skill alignment, resume formatting, experience strength, and keyword relevance.
Return ONLY one valid JSON object with this exact structure and no markdown:
{
  "overallScore": <number 0-100>,
  "keywordScore": <number 0-100>,
  "formatScore": <number 0-100>,
  "experienceScore": <number 0-100>,
  "skillsScore": <number 0-100>,
  "matchedSkills": [<string>],
  "missingSkills": [<string>],
  "suggestions": [<string>],
  "summary": <string>
}
Rules:
- Every score must be an integer from 0 to 100.
- suggestions must be short, practical, and actionable strings.
- summary must be 2-4 concise sentences.
- If a target role or job context is provided, use it in your scoring.`;

    const contextBlock = normalizedTargetRole
      ? `Target role:\n${normalizedTargetRole}`
      : normalizedJobDescription
        ? `Target job context:\n${normalizedJobDescription}`
        : 'Target role:\nGeneral ATS review';

    const raw = await callOllama({
      systemPrompt: system,
      messages: [{
        role: 'user',
        content: `Resume:\n${normalizedResumeText}\n\n${contextBlock}`,
      }],
      maxTokens: 1400,
      format: 'json',
    });

    const parsed = extractJsonObject(raw);
    const analysis = normalizeAnalysis(parsed);
    const saved = await resumeAnalysisService.saveResumeAnalysis({
      userId: req.user.id,
      resumeText: normalizedResumeText,
      targetRole: normalizedTargetRole || normalizedJobDescription,
      analysis,
    });

    try {
      await authService.pushNotification(req.user.id, {
        message: `Your resume was analyzed. Overall Score: ${analysis.overallScore}/100`,
        type: 'success',
      });
    } catch (notificationErr) {
      console.warn('Unable to save resume analysis notification:', notificationErr.message);
    }

    res.json({
      success: true,
      analysis,
      savedAt: saved.createdAt,
      analysisId: saved._id,
    });
  } catch (err) {
    next(err);
  }
};

const matchJobs = async (req, res, next) => {
  try {
    const { resumeText, jobDescription } = req.body;
    const normalizedResumeText = String(resumeText || '').trim();
    const normalizedJobDescription = String(jobDescription || '').trim();

    if (!normalizedResumeText || !normalizedJobDescription) {
      throw Object.assign(new Error('Resume text and job description are required'), { status: 400 });
    }

    const system = `You are an ATS resume comparison expert.
Compare the resume against the job description and return ONLY one valid JSON object with this exact structure:
{
  "matchPercentage": <number 0-100>,
  "matchedKeywords": [<string>],
  "missingKeywords": [<string>],
  "recommendation": <string>,
  "improvements": [<string>]
}
Rules:
- matchPercentage must be an integer from 0 to 100.
- matchedKeywords and missingKeywords must contain short keyword or skill phrases only.
- recommendation must be a short paragraph of 2-4 sentences.
- improvements must be short actionable strings.
- Return ONLY JSON, no markdown or extra explanation.`;

    const userMsg = `Resume:\n${normalizedResumeText}\n\nJob Description:\n${normalizedJobDescription}`;
    const raw = await callOllama({
      systemPrompt: system,
      messages: [{ role: 'user', content: userMsg }],
      maxTokens: 1200,
      format: 'json',
    });

    const parsed = extractJsonObject(raw);
    const result = {
      matchPercentage: normalizeScore(parsed.matchPercentage),
      matchedKeywords: normalizeStringArray(parsed.matchedKeywords),
      missingKeywords: normalizeStringArray(parsed.missingKeywords),
      recommendation: String(parsed.recommendation || '').trim(),
      improvements: normalizeStringArray(parsed.improvements),
    };

    res.json({ success: true, comparison: result });
  } catch (err) { next(err); }
};

const improveResume = async (req, res, next) => {
  try {
    const { resumeText, targetRole } = req.body;
    if (!resumeText) throw Object.assign(new Error('Resume text required'), { status: 400 });

    const system = `You are a professional resume coach. Give actionable improvement advice. Return ONLY valid JSON:
{
  "improvements": [{"section":<string>, "issue":<string>, "fix":<string>, "priority":<"high"|"medium"|"low">}],
  "rewrittenSummary": <string - improved professional summary>,
  "keywordsToAdd": [<string>]
}
Return ONLY JSON, no markdown.`;

    const userMsg = `Resume:\n${resumeText}\nTarget Role: ${targetRole || 'Software Engineer'}`;
    const raw = await callOllama({
      systemPrompt: system,
      messages: [{ role: 'user', content: userMsg }],
      format: 'json',
    });
    const result = extractJsonObject(raw);
    res.json({ success: true, improvements: result });
  } catch (err) { next(err); }
};

const getCareerGuidanceHistory = async (req, res, next) => {
  try {
    const history = await careerGuidanceService.listCareerGuidanceSessions(req.user.id, 8);
    res.json({ success: true, history });
  } catch (err) {
    next(err);
  }
};

const getCareerGuidancePreset = async (req, res, next) => {
  try {
    const stage = String(req.params.stage || '').trim();
    const preset = CAREER_PRESET_LIBRARY[stage];

    if (!preset) {
      throw Object.assign(new Error('Career guidance preset not found'), { status: 404 });
    }

    res.json({ success: true, preset });
  } catch (err) {
    next(err);
  }
};

const getCareerGuidanceTopicDetail = async (req, res, next) => {
  try {
    const sessionId = String(req.body.sessionId || '').trim();
    const topicType = String(req.body.topicType || '').trim();
    const topicTitle = String(req.body.topicTitle || '').trim();
    const focus = String(req.body.focus || 'overview').trim();

    if (!sessionId) {
      throw Object.assign(new Error('Career guidance session ID is required'), { status: 400 });
    }

    if (!topicType || !topicTitle) {
      throw Object.assign(new Error('Topic type and title are required'), { status: 400 });
    }

    const session = await careerGuidanceService.getCareerGuidanceSessionById(sessionId, req.user.id);
    const detail = buildCareerTopicDetail({
      session,
      topicType,
      topicTitle,
      focus,
    });

    res.json({ success: true, detail });
  } catch (err) {
    next(err);
  }
};

const generateCareerGuidance = async (req, res, next) => {
  try {
    const educationStage = String(req.body.educationStage || '').trim();
    const favoriteSubjects = parseSkills(req.body.favoriteSubjects);
    const interests = parseSkills(req.body.interests);
    const strengths = parseSkills(req.body.strengths);
    const goals = String(req.body.goals || '').trim();
    const workStyle = String(req.body.workStyle || '').trim();
    const budget = String(req.body.budget || '').trim();
    const notes = String(req.body.notes || '').trim();

    if (!educationStage) {
      throw Object.assign(new Error('Education stage is required for career guidance'), { status: 400 });
    }

    if (!interests.length && !strengths.length && !goals) {
      throw Object.assign(new Error('Please add at least interests, strengths, or a career goal'), { status: 400 });
    }

    const guidance = buildCareerGuidancePlan({
      educationStage,
      favoriteSubjects,
      interests,
      strengths,
      goals,
      workStyle,
      budget,
      notes,
    });

    if (!guidance.recommendedPaths.length) {
      throw Object.assign(new Error('Career guidance recommendations could not be generated'), { status: 502 });
    }

    const saved = await careerGuidanceService.saveCareerGuidanceSession({
      userId: req.user.id,
      educationStage,
      favoriteSubjects,
      interests,
      strengths,
      goals,
      workStyle,
      budget,
      notes,
      guidance,
    });

    try {
      await authService.pushNotification(req.user.id, {
        message: `Your career guidance plan is ready for ${getEducationStageLabel(educationStage)}.`,
        type: 'success',
      });
    } catch (notificationErr) {
      console.warn('Unable to save career guidance notification:', notificationErr.message);
    }

    res.json({ success: true, guidance: saved });
  } catch (err) {
    next(err);
  }
};

const chat = async (req, res, next) => {
  try {
    const { message, history = [], userRole = 'student' } = req.body;
    if (!message) throw Object.assign(new Error('Message required'), { status: 400 });

    const system = userRole === 'company'
      ? 'You are an HR assistant helping recruiters with hiring, job descriptions, and candidate evaluation.'
      : 'You are a career assistant helping students with resume, job search, and interview tips.';

    const sanitizedHistory = Array.isArray(history)
      ? history
        .filter((item) => item && ['user', 'assistant'].includes(item.role) && typeof item.content === 'string' && item.content.trim())
        .map((item) => ({ role: item.role, content: item.content.trim() }))
      : [];

    if (!sanitizedHistory.length || sanitizedHistory[sanitizedHistory.length - 1].content !== message.trim()) {
      sanitizedHistory.push({ role: 'user', content: message.trim() });
    }

    let reply = '';
    let fallback = false;

    try {
      reply = await callOllama({
        systemPrompt: system,
        messages: sanitizedHistory,
        maxTokens: 1024,
      });

      if (!reply) {
        throw Object.assign(new Error('Local AI returned an empty response'), { status: 502 });
      }
    } catch (err) {
      if (!shouldUseLocalChatFallback(err)) throw err;

      fallback = true;
      reply = buildLocalChatFallback(message, userRole);
      console.warn(`[ai-chat] Falling back to local guidance because Ollama is unavailable: ${err.message}`);
    }

    res.json({
      success: true,
      reply,
      source: fallback ? 'local-fallback' : 'ollama',
      fallback,
    });
  } catch (err) { next(err); }
};

const getInterviewHistory = async (req, res, next) => {
  try {
    const history = await interviewSessionService.listInterviewSessions(req.user.id, 12);
    res.json({ success: true, history });
  } catch (err) {
    next(err);
  }
};

const startInterview = async (req, res, next) => {
  try {
    const targetRole = String(req.body.targetRole || '').trim();
    const focus = String(req.body.focus || 'General Mix').trim() || 'General Mix';
    const durationMinutes = Math.max(5, Number(req.body.durationMinutes) || 15);
    const specificSkills = parseSkills(req.body.specificSkills);
    const jobDescription = String(req.body.jobDescription || '').trim();
    const jobUrl = String(req.body.jobUrl || '').trim();

    if (!targetRole) {
      throw Object.assign(new Error('Target role is required to start interview practice'), { status: 400 });
    }

    const maxQuestions = deriveInterviewQuestionCount(durationMinutes);
    const system = `You are a realistic but encouraging AI mock interviewer.
Generate an opening intro and the very first interview question for a candidate.
Return ONLY valid JSON with this exact structure:
{
  "intro": <string>,
  "firstQuestion": <string>
}
Rules:
- Tailor the question to the provided role, focus, skills, and job context.
- The intro should be 1-2 short sentences.
- The firstQuestion must be one concrete interview question only.
- Return only JSON.`;

    const raw = await callOllama({
      systemPrompt: system,
      messages: [{
        role: 'user',
        content: `${buildInterviewContext({
          targetRole,
          focus,
          durationMinutes,
          specificSkills,
          jobDescription,
          jobUrl,
        })}\n\nPlanned question count: ${maxQuestions}`,
      }],
      maxTokens: 600,
      format: 'json',
    });

    const parsed = extractJsonObject(raw);
    const intro = String(parsed.intro || '').trim();
    const firstQuestion = String(parsed.firstQuestion || '').trim();

    if (!firstQuestion) {
      throw Object.assign(new Error('AI could not generate the first interview question'), { status: 502 });
    }

    const session = await interviewSessionService.createInterviewSession({
      userId: req.user.id,
      userRole: req.user.role || 'student',
      targetRole,
      focus,
      durationMinutes,
      specificSkills,
      jobDescription,
      jobUrl,
      maxQuestions,
      intro,
      firstQuestion,
    });

    res.json({ success: true, session });
  } catch (err) {
    next(err);
  }
};

const answerInterview = async (req, res, next) => {
  try {
    const sessionId = String(req.body.sessionId || '').trim();
    const answer = String(req.body.answer || '').trim();

    if (!sessionId) throw Object.assign(new Error('Interview session ID is required'), { status: 400 });
    if (!answer) throw Object.assign(new Error('Please enter your answer before continuing'), { status: 400 });

    const session = await interviewSessionService.getInterviewSessionById(sessionId, req.user.id);
    if (session.status !== 'active') {
      throw Object.assign(new Error('This interview session is already completed'), { status: 400 });
    }

    const currentRound = session.rounds[session.rounds.length - 1];
    const currentQuestionNumber = session.rounds.length;
    const shouldForceEnd = currentQuestionNumber >= session.maxQuestions;
    const transcriptForPrompt = buildInterviewTranscript(session.rounds, session.intro, {
      maxRounds: 2,
      questionLimit: 200,
      answerLimit: 260,
      feedbackLimit: 160,
    });
    const system = `You are conducting a mock interview and coaching the candidate in real time.
Evaluate the candidate's latest answer briefly, then either ask the next interview question or end the interview.
Return ONLY valid JSON with this exact structure:
{
  "score": <number 0-100>,
  "feedback": <string>,
  "nextQuestion": <string>,
  "shouldEnd": <boolean>,
  "finalSummary": <string>,
  "finalScore": <number 0-100>
}
Rules:
- feedback should be 1-2 concise coaching sentences.
- If shouldEnd is false, nextQuestion must contain exactly one next interview question and finalSummary must be an empty string.
- If shouldEnd is true, nextQuestion must be an empty string and finalSummary must be a concise 2-3 sentence wrap-up.
- Respect the provided question limit instruction.
- Return only JSON.`;

    const raw = await callOllama({
      systemPrompt: system,
      messages: [{
        role: 'user',
        content: `${buildInterviewContext(session)}

Interview transcript so far:
${transcriptForPrompt}

Current question number: ${currentQuestionNumber} of ${session.maxQuestions}
Current question:
${trimPromptText(currentRound.question, 220)}

Candidate answer:
${trimPromptText(answer, 320)}

Instruction: ${shouldForceEnd ? 'This answer completes the interview. Set shouldEnd to true.' : 'Provide coaching feedback and then ask one next question.'}`,
      }],
      maxTokens: 420,
      format: 'json',
    });

    const parsed = extractJsonObject(raw);
    const shouldEnd = shouldForceEnd || Boolean(parsed.shouldEnd);
    const updatedSession = await interviewSessionService.saveInterviewAnswer({
      sessionId,
      userId: req.user.id,
      answer,
      feedback: String(parsed.feedback || '').trim(),
      score: normalizeScore(parsed.score),
      nextQuestion: shouldEnd ? '' : String(parsed.nextQuestion || '').trim(),
      shouldEnd,
      finalSummary: shouldEnd ? String(parsed.finalSummary || '').trim() : '',
      strengths: [],
      improvements: [],
      finalScore: shouldEnd ? normalizeScore(parsed.finalScore || parsed.score) : null,
    });

    if (shouldEnd) {
      try {
        await authService.pushNotification(req.user.id, {
          message: `Your AI interview practice was completed. Final Score: ${updatedSession.finalScore || updatedSession.averageScore || 0}/100`,
          type: 'success',
        });
      } catch (notificationErr) {
        console.warn('Unable to save interview completion notification:', notificationErr.message);
      }
    }

    res.json({ success: true, session: updatedSession });
  } catch (err) {
    next(err);
  }
};

const finishInterview = async (req, res, next) => {
  try {
    const sessionId = String(req.body.sessionId || '').trim();
    if (!sessionId) throw Object.assign(new Error('Interview session ID is required'), { status: 400 });

    const session = await interviewSessionService.getInterviewSessionById(sessionId, req.user.id);
    if (session.status === 'completed') {
      return res.json({ success: true, session });
    }

    const answeredRounds = session.rounds.filter((round) => round.answer);
    if (!answeredRounds.length) {
      const finished = await interviewSessionService.finishInterviewSession({
        sessionId,
        userId: req.user.id,
        finalSummary: 'Interview ended before any answer was submitted. Start a new session to practice again.',
        strengths: [],
        improvements: ['Submit at least one answer to receive detailed coaching feedback.'],
        finalScore: 0,
      });
      return res.json({ success: true, session: finished });
    }

    const system = `You are a mock interview coach.
Review the finished interview transcript and return ONLY valid JSON with this exact structure:
{
  "finalSummary": <string>,
  "finalScore": <number 0-100>
}
Rules:
- finalSummary should be 2-3 concise sentences.
- finalScore must be an integer from 0 to 100.
- Return only JSON.`;

    const raw = await callOllama({
      systemPrompt: system,
      messages: [{
        role: 'user',
        content: `${buildInterviewContext(session)}

Finished interview transcript:
${buildInterviewTranscript(session.rounds, session.intro, {
  maxRounds: 4,
  questionLimit: 220,
  answerLimit: 280,
  feedbackLimit: 160,
})}

Create the final evaluation now.`,
      }],
      maxTokens: 320,
      format: 'json',
    });

    const parsed = extractJsonObject(raw);
    const finished = await interviewSessionService.finishInterviewSession({
      sessionId,
      userId: req.user.id,
      finalSummary: String(parsed.finalSummary || '').trim(),
      strengths: [],
      improvements: [],
      finalScore: normalizeScore(parsed.finalScore),
    });

    try {
      await authService.pushNotification(req.user.id, {
        message: `Your AI interview practice was completed. Final Score: ${finished.finalScore || finished.averageScore || 0}/100`,
        type: 'success',
      });
    } catch (notificationErr) {
      console.warn('Unable to save interview completion notification:', notificationErr.message);
    }

    res.json({ success: true, session: finished });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  analyzeResume,
  matchJobs,
  improveResume,
  generateCareerGuidance,
  getCareerGuidanceHistory,
  getCareerGuidancePreset,
  getCareerGuidanceTopicDetail,
  chat,
  getInterviewHistory,
  startInterview,
  answerInterview,
  finishInterview,
};
