// ═══════════════════════════════════════════
//  AI Powered Placement Management System - Frontend Script
// ═══════════════════════════════════════════

const API_BASE = window.location.origin;
const SESSION_KEY = 'smartats_session';
const RESUME_HISTORY_KEY = 'smartats_resume_history';
const SCORE_RING_CIRCUMFERENCE = 364;
const PROFILE_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
let authSession = { token: null, user: null };
let resumeHistoryChart = null;
const dashCharts = { status: null, match: null, activity: null };
let notificationsState = [];
let jobsState = [];
let applicationsState = [];
let topCandidatesState = [];
let adminOverviewState = null;
let recruiterJobsState = [];
let recruiterApplicationsState = [];
let recruiterReviewTargetId = '';
let interviewPracticeState = { activeSession: null, history: [], activeTab: 'start' };
let careerGuidanceState = { history: [], latest: null, loaded: false };
let careerGuidanceDetailState = { sessionId: '', detail: null, loading: false, activeKey: '' };
const extraCharts = { rank: null, dist: null, growth: null };

const CAREER_STAGE_LABELS = {
  after_10th: 'After 10th',
  after_12th_science: 'After 12th Science',
  after_12th_commerce: 'After 12th Commerce',
  after_12th_arts: 'After 12th Arts / Humanities',
  diploma: 'Diploma / Polytechnic',
  undergraduate: 'Undergraduate',
  graduate: 'Graduate',
  other: 'Other Stage',
};

// ── INIT ──
window.addEventListener('load', async () => {
  const isReady = await loadSession();
  if (!isReady) return;
  Chart.defaults.color = '#94a3b8';
  Chart.defaults.font.family = "'DM Sans', sans-serif";
  await loadResumeAnalytics();
  await loadNotifications();
  setupDashboardBindings();
  if ((authSession.user?.role || 'student') === 'company') {
    await loadRecruiterJobs();
    await loadRecruiterApplications();
  } else {
    await loadJobs();
    await loadApplications();
  }
  await loadTopCandidates();
  await loadAdminOverview();
  bindProfileSave();
  syncResumeAnalysisUI();
});

// ── SESSION ──
async function loadSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!saved?.token) {
      redirectToLogin();
      return false;
    }

    authSession = {
      token: saved.token,
      user: saved.user || null,
    };

    const data = await apiRequest('/api/auth/me');
    authSession.user = data.user;
    persistSession();
    applySession();
    notificationsState = Array.isArray(data.user?.notifications)
      ? [...data.user.notifications].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      : notificationsState;
    renderNotifications(notificationsState);
    return true;
  } catch (err) {
    if (err?.status === 401 || !authSession.user) {
      redirectToLogin();
      return false;
    }

    applySession();
    showToast('Unable to refresh your profile. Showing saved session data.');
    return true;
  }
}

function applySession() {
  const user = getStoredSessionUser() || authSession.user;
  const name = getDisplayName(user);
  const initials = getInitials(name);
  const role = user?.role || 'student';
  const roleLabel = getRoleLabel(role);
  const firstName = name.split(' ')[0];
  const profileMeta = getProfileMeta(user);

  // Sidebar profile badge
  renderProfileAvatar('sidebarAvatar', user, name);
  document.getElementById('sidebarName').textContent = name;
  setText('sidebarEmail', user?.email || '');
  document.getElementById('sidebarRole').textContent = roleLabel;

  // Dropdown header
  renderProfileAvatar('pdAvatar', user, name);
  document.getElementById('pdName').textContent = name;
  document.getElementById('pdEmail').textContent = user?.email || '';

  // Dashboard welcome
  const welcomeEl = document.getElementById('dashWelcomeName');
  if (welcomeEl) welcomeEl.textContent = firstName;
  const subEl = document.getElementById('dashWelcomeSub');
  if (subEl) subEl.textContent = role === 'company'
    ? "Here's your recruitment activity overview"
    : "Here's your career activity overview";

  renderProfileAvatar('modalAvatar', user, name);
  setText('modalName', name);
  setText('modalSub', profileMeta ? `${roleLabel} · ${profileMeta}` : roleLabel);

  // Show/hide role-specific nav sections
  const studentNav = document.getElementById('student-nav');
  const companyNav = document.getElementById('company-nav');
  if (role === 'company') {
    if (studentNav) studentNav.style.display = 'none';
    if (companyNav) companyNav.style.display = 'block';
  } else {
    if (studentNav) studentNav.style.display = 'block';
    if (companyNav) companyNav.style.display = 'none';
  }

  populateProfileForm(user);

  if (Array.isArray(user?.notifications)) {
    notificationsState = [...user.notifications].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    renderNotifications(notificationsState);
  }
}

function setVal(id, val) {
  const el = document.getElementById(id);
  if (el) el.value = val;
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

function getDisplayName(user = {}) {
  if (user?.role === 'company') {
    return user?.hrContactName?.trim() || user?.name?.trim() || user?.companyName?.trim() || user?.username || 'User';
  }
  return user?.name?.trim() || user?.username || 'User';
}

function getRoleLabel(role = 'student') {
  if (role === 'company') return 'Company';
  if (role === 'admin') return 'Admin';
  return 'Student';
}

function getProfileMeta(user = {}) {
  if (!user) return '';
  if (user.role === 'company') {
    return [user.companyName, user.industry].filter(Boolean).join(' · ');
  }
  return [user.university, user.degree].filter(Boolean).join(' · ');
}

function getStoredSessionUser() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null')?.user || null;
  } catch (_) {
    return null;
  }
}

function getCurrentUserId() {
  const user = authSession.user || getStoredSessionUser();
  return String(user?._id || user?.id || '');
}

function persistSession() {
  localStorage.setItem(SESSION_KEY, JSON.stringify(authSession));
}

function getResumeHistoryStore() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RESUME_HISTORY_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function getResumeHistory() {
  const userId = getCurrentUserId();
  if (!userId) return [];
  const store = getResumeHistoryStore();
  return Array.isArray(store[userId]) ? store[userId] : [];
}

function setResumeHistory(entries) {
  const userId = getCurrentUserId();
  if (!userId) return;

  const store = getResumeHistoryStore();
  store[userId] = entries.slice(-10);
  localStorage.setItem(RESUME_HISTORY_KEY, JSON.stringify(store));
}

function saveResumeHistoryEntry(analysis, timestamp = new Date().toISOString()) {
  const entry = {
    timestamp,
    overallScore: Number(analysis.overallScore || 0),
    keywordScore: Number(analysis.keywordScore || 0),
    formatScore: Number(analysis.formatScore || 0),
    experienceScore: Number(analysis.experienceScore || 0),
    skillsScore: Number(analysis.skillsScore || 0),
    matchedSkills: Array.isArray(analysis.matchedSkills) ? analysis.matchedSkills : [],
    missingSkills: Array.isArray(analysis.missingSkills) ? analysis.missingSkills : [],
    suggestions: Array.isArray(analysis.suggestions) ? analysis.suggestions : [],
    summary: analysis.summary || '',
    targetRole: analysis.targetRole || '',
  };

  const entries = getResumeHistory();
  entries.push(entry);
  setResumeHistory(entries);
  return entry;
}

function getLatestResumeHistoryEntry() {
  const entries = getResumeHistory();
  return entries.length ? entries[entries.length - 1] : null;
}

function normalizeResumeHistoryEntry(entry = {}) {
  return {
    timestamp: entry.createdAt || entry.timestamp || new Date().toISOString(),
    overallScore: Number(entry.overallScore || 0),
    keywordScore: Number(entry.keywordScore || 0),
    formatScore: Number(entry.formatScore || 0),
    experienceScore: Number(entry.experienceScore || 0),
    skillsScore: Number(entry.skillsScore || 0),
    matchedSkills: Array.isArray(entry.matchedSkills) ? entry.matchedSkills : [],
    missingSkills: Array.isArray(entry.missingSkills) ? entry.missingSkills : [],
    suggestions: Array.isArray(entry.suggestions) ? entry.suggestions : [],
    summary: entry.summary || '',
    targetRole: entry.targetRole || '',
  };
}

async function loadResumeAnalytics() {
  try {
    const data = await apiRequest('/api/analytics/resume-history');
    const rawHistory = Array.isArray(data) ? data : data.history;
    const history = Array.isArray(rawHistory)
      ? rawHistory.map(normalizeResumeHistoryEntry)
      : [];
    setResumeHistory(history);
  } catch (err) {
    if (err?.status !== 401) {
      showToast('Unable to refresh analytics history. Using saved dashboard data.');
    }
  }
}

function splitName(name = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' '),
  };
}

function toggleHidden(id, hidden) {
  const el = document.getElementById(id);
  if (el) el.hidden = hidden;
}

function configureProfileFields(role = 'student') {
  const isCompany = role === 'company';
  toggleHidden('pf-student-name-row', isCompany);
  toggleHidden('pf-student-main-row', isCompany);
  toggleHidden('pf-student-academic-row', isCompany);
  toggleHidden('pf-student-extra-row', isCompany);
  toggleHidden('pf-student-github-row', isCompany);
  toggleHidden('pf-company-main-row', !isCompany);
  toggleHidden('pf-company-contact-row', !isCompany);
  toggleHidden('pf-company-extra-row', !isCompany);
}

function populateProfileForm(user = authSession.user) {
  if (!user) return;

  const role = user.role || 'student';
  const isCompany = role === 'company';
  const { firstName, lastName } = splitName(user.name || '');
  const hrContactName = user.hrContactName || user.name || '';

  configureProfileFields(role);

  setVal('pf-fname', isCompany ? '' : firstName);
  setVal('pf-lname', isCompany ? '' : lastName);
  setVal('pf-username', isCompany ? '' : (user.username || ''));
  setVal('pf-phone', isCompany ? '' : (user.phone || ''));
  setVal('pf-uni', isCompany ? '' : (user.university || ''));
  setVal('pf-degree', isCompany ? '' : (user.degree || ''));
  setVal('pf-year', isCompany ? '' : (user.graduationYear || ''));
  setVal('pf-li', isCompany ? '' : (user.linkedinUrl || ''));
  setVal('pf-gh', isCompany ? '' : (user.githubUrl || ''));
  setVal('pf-company', isCompany ? (user.companyName || '') : '');
  setVal('pf-username-company', isCompany ? (user.username || '') : '');
  setVal('pf-industry', isCompany ? (user.industry || '') : '');
  setVal('pf-hrname', isCompany ? hrContactName : '');
  setVal('pf-phone-company', isCompany ? (user.phone || '') : '');
  setVal('pf-li-company', isCompany ? (user.linkedinUrl || '') : '');
  setVal('pf-bio', user.bio || '');
}

function syncSessionNotifications(notifications) {
  const safeNotifications = Array.isArray(notifications) ? notifications : [];
  authSession.user = {
    ...(authSession.user || {}),
    notifications: safeNotifications,
  };
  persistSession();
}

function fieldValue(id) {
  return (document.getElementById(id)?.value || '').trim();
}

function addChangedField(target, key, nextValue, currentValue) {
  if (nextValue !== currentValue) {
    target[key] = nextValue;
  }
}

function buildProfileUpdatePayload(user = authSession.user) {
  const isCompany = user?.role === 'company';
  const changes = {};

  if (isCompany) {
    addChangedField(changes, 'companyName', fieldValue('pf-company'), (user.companyName || '').trim());
    addChangedField(changes, 'username', fieldValue('pf-username-company').toLowerCase(), (user.username || '').trim().toLowerCase());
    addChangedField(changes, 'industry', fieldValue('pf-industry'), (user.industry || '').trim());
    addChangedField(changes, 'hrContactName', fieldValue('pf-hrname'), (user.hrContactName || user.name || '').trim());
    addChangedField(changes, 'phone', fieldValue('pf-phone-company'), (user.phone || '').trim());
    addChangedField(changes, 'linkedinUrl', fieldValue('pf-li-company'), (user.linkedinUrl || '').trim());
    addChangedField(changes, 'bio', fieldValue('pf-bio'), (user.bio || '').trim());
    return changes;
  }

  const fullName = [fieldValue('pf-fname'), fieldValue('pf-lname')].filter(Boolean).join(' ').trim();
  addChangedField(changes, 'name', fullName, (user.name || '').trim());
  addChangedField(changes, 'username', fieldValue('pf-username').toLowerCase(), (user.username || '').trim().toLowerCase());
  addChangedField(changes, 'phone', fieldValue('pf-phone'), (user.phone || '').trim());
  addChangedField(changes, 'university', fieldValue('pf-uni'), (user.university || '').trim());
  addChangedField(changes, 'degree', fieldValue('pf-degree'), (user.degree || '').trim());
  addChangedField(changes, 'graduationYear', fieldValue('pf-year'), (user.graduationYear || '').trim());
  addChangedField(changes, 'linkedinUrl', fieldValue('pf-li'), (user.linkedinUrl || '').trim());
  addChangedField(changes, 'githubUrl', fieldValue('pf-gh'), (user.githubUrl || '').trim());
  addChangedField(changes, 'bio', fieldValue('pf-bio'), (user.bio || '').trim());
  return changes;
}

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function renderProfileAvatar(id, user = authSession.user, fallbackName = '') {
  const el = document.getElementById(id);
  if (!el) return;

  const name = fallbackName || getDisplayName(user || {});
  const avatar = String(user?.avatar || '').trim();
  el.classList.toggle('has-photo', Boolean(avatar));
  if (avatar) {
    el.innerHTML = `<img class="avatar-photo" src="${escapeHtmlText(avatar)}" alt="Profile photo">`;
  } else {
    el.textContent = getInitials(name);
  }
}

function setProfilePhotoStatus(message = '', type = '') {
  const status = document.getElementById('profilePhotoStatus');
  if (!status) return;
  status.textContent = message || 'Tap the avatar or use Change Photo to upload your picture.';
  status.classList.toggle('success', type === 'success');
  status.classList.toggle('error', type === 'error');
}

function triggerProfilePhotoUpload() {
  const input = document.getElementById('profilePhotoInput');
  if (!input) {
    showToast('Photo upload is not ready yet');
    return;
  }
  input.click();
}

function readProfilePhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read this image file.'));
    reader.readAsDataURL(file);
  });
}

async function handleProfilePhotoSelected(event) {
  const input = event?.target;
  const file = input?.files?.[0];
  if (!file) return;

  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type)) {
    setProfilePhotoStatus('Please choose a JPG, PNG, WEBP, or GIF image.', 'error');
    showToast('Please choose a JPG, PNG, WEBP, or GIF image');
    input.value = '';
    return;
  }

  if (file.size > PROFILE_PHOTO_MAX_BYTES) {
    setProfilePhotoStatus('Image is too large. Please upload an image under 2 MB.', 'error');
    showToast('Profile photo must be under 2 MB');
    input.value = '';
    return;
  }

  const button = document.getElementById('profilePhotoBtn');
  const originalLabel = button?.textContent || 'Change Photo';
  if (button) {
    button.disabled = true;
    button.textContent = 'Uploading...';
  }
  setProfilePhotoStatus('Uploading profile photo...', '');

  try {
    const avatar = await readProfilePhoto(file);
    const data = await apiRequest('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ avatar }),
    });

    authSession.user = data.user;
    persistSession();
    applySession();
    setProfilePhotoStatus(`${file.name} uploaded successfully.`, 'success');
    showToast('Profile photo updated');
  } catch (err) {
    setProfilePhotoStatus(err.message || 'Unable to upload profile photo.', 'error');
    showToast(err.message || 'Unable to upload profile photo');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalLabel;
    }
    if (input) input.value = '';
  }
}

function clearSession() {
  authSession = { token: null, user: null };
  localStorage.removeItem(SESSION_KEY);
}

function redirectToLogin() {
  clearSession();
  window.location.replace('login.html');
}

function handleLogout() {
  closeProfileDropdown();
  clearSession();
  showToast('Logged out successfully');
  setTimeout(() => { window.location.replace('login.html'); }, 600);
}

// ── API ──
async function apiRequest(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (authSession.token) headers.Authorization = `Bearer ${authSession.token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || 'Request failed');
    err.status = res.status;
    if (res.status === 401) redirectToLogin();
    throw err;
  }
  return data;
}

// ── NAVIGATION ──
function showPanel(id, el) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const panel = document.getElementById('panel-' + id);
  if (panel) panel.classList.add('active');
  if (el) el.classList.add('active');
  if (id === 'dashboard') initDashCharts();
  if (id === 's-guidance') loadCareerGuidanceHistory();
  if (id === 's-jobs') loadJobs();
  if (id === 's-track') loadApplications();
  if (id === 'r-skills') loadRecruiterJobs();
  if (id === 'r-applicants' || id === 'r-shortlist') loadRecruiterApplications();
  if (id === 'ai-interview') loadInterviewPracticeHistory();
  if (id === 'jm-rank') loadTopCandidates();
  if (id === 'admin') loadAdminOverview();
}

function switchTab(el, targetId) {
  el.parentElement.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  ['sl-pending', 'sl-shortlisted', 'sl-rejected'].forEach(c => {
    const e = document.getElementById(c); if (e) e.style.display = 'none';
  });
  const t = document.getElementById(targetId); if (t) t.style.display = 'block';
}

// ── PROFILE DROPDOWN ──
function toggleProfileDropdown(event) {
  event.stopPropagation();
  const sp = document.getElementById('sidebarProfile');
  const dd = document.getElementById('profileDropdown');
  const isOpen = sp.classList.toggle('open');
  dd.hidden = !isOpen;
}

function closeProfileDropdown() {
  document.getElementById('sidebarProfile').classList.remove('open');
  document.getElementById('profileDropdown').hidden = true;
}

document.addEventListener('click', (e) => {
  if (!e.target.closest('#sidebarProfile')) closeProfileDropdown();
});

// ── PROFILE MODAL ──
function openProfileModal() {
  closeProfileDropdown();
  const user = getStoredSessionUser() || authSession.user;
  const name = getDisplayName(user);
  const roleLabel = getRoleLabel(user?.role);
  const profileMeta = getProfileMeta(user);
  renderProfileAvatar('modalAvatar', user, name);
  document.getElementById('modalName').textContent = name;
  document.getElementById('modalSub').textContent = (user?.role === 'company' ? 'Company · ' : 'Student · ') + (user?.university || user?.companyName || 'Active');
  document.getElementById('modalSub').textContent = profileMeta ? `${roleLabel} · ${profileMeta}` : roleLabel;
  populateProfileForm(user);
  document.getElementById('profileOverlay').classList.add('show');
}

function closeProfileModal(e) {
  if (!e || e.target === document.getElementById('profileOverlay'))
    document.getElementById('profileOverlay').classList.remove('show');
}

function resetChangePasswordForm() {
  setVal('cp-old-password', '');
  setVal('cp-new-password', '');
  setVal('cp-confirm-password', '');
  setText('cp-error', '');
}

function openChangePasswordModal() {
  closeProfileDropdown();
  const profileOverlay = document.getElementById('profileOverlay');
  if (profileOverlay) profileOverlay.classList.remove('show');
  resetChangePasswordForm();
  document.getElementById('changePasswordOverlay')?.classList.add('show');
}

function closeChangePasswordModal(e) {
  const overlay = document.getElementById('changePasswordOverlay');
  if (!overlay) return;
  if (!e || e.target === overlay) {
    overlay.classList.remove('show');
    resetChangePasswordForm();
  }
}

async function saveNewPassword() {
  const currentPassword = String(document.getElementById('cp-old-password')?.value || '').trim();
  const newPassword = String(document.getElementById('cp-new-password')?.value || '').trim();
  const confirmPassword = String(document.getElementById('cp-confirm-password')?.value || '').trim();
  const errorEl = document.getElementById('cp-error');
  const button = document.getElementById('changePasswordBtn');
  const defaultLabel = button?.dataset.defaultLabel || 'Update Password';

  if (errorEl) errorEl.textContent = '';

  if (!currentPassword || !newPassword || !confirmPassword) {
    if (errorEl) errorEl.textContent = 'Please fill in all password fields.';
    return;
  }

  if (newPassword.length < 8) {
    if (errorEl) errorEl.textContent = 'New password must be at least 8 characters.';
    return;
  }

  if (newPassword !== confirmPassword) {
    if (errorEl) errorEl.textContent = 'New password and confirm password do not match.';
    return;
  }

  if (currentPassword === newPassword) {
    if (errorEl) errorEl.textContent = 'New password must be different from old password.';
    return;
  }

  if (button) {
    button.dataset.defaultLabel = defaultLabel;
    button.disabled = true;
    button.textContent = 'Updating...';
  }

  try {
    const data = await apiRequest('/api/auth/change-password', {
      method: 'PATCH',
      body: JSON.stringify({
        currentPassword,
        newPassword,
      }),
    });

    if (data.user) {
      authSession.user = data.user;
      persistSession();
      applySession();
    }
    await loadNotifications();
    showToast('Password changed successfully');
    closeChangePasswordModal();
  } catch (err) {
    if (errorEl) errorEl.textContent = err.message || 'Unable to change password.';
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = defaultLabel;
    }
  }
}

function bindProfileSave() {
  const btn = document.getElementById('profileSaveBtn');
  if (!btn || btn.dataset.bound) return;
  btn.dataset.bound = 'true';
}

function bindChangePasswordTriggers() {
  document.querySelectorAll('button').forEach((button) => {
    if (button.dataset.changePasswordBound) return;
    const label = String(button.textContent || '').trim();
    if (!label.includes('Change Password')) return;
    button.dataset.changePasswordBound = 'true';
    button.setAttribute('onclick', 'openChangePasswordModal()');
  });
}

function bindProfilePhotoTriggers() {
  const avatar = document.getElementById('modalAvatar');
  if (avatar && !avatar.dataset.photoBound) {
    avatar.dataset.photoBound = 'true';
    avatar.classList.add('modal-avatar');
    avatar.setAttribute('title', 'Upload profile picture');
    avatar.addEventListener('click', triggerProfilePhotoUpload);
  }

  document.querySelectorAll('button').forEach((button) => {
    if (button.dataset.profilePhotoBound) return;
    const label = String(button.textContent || '').trim();
    if (!label.includes('Change Photo')) return;
    button.dataset.profilePhotoBound = 'true';
    button.id = button.id || 'profilePhotoBtn';
    button.setAttribute('onclick', 'triggerProfilePhotoUpload()');
  });
}

async function saveProfile() {
  const currentUser = authSession.user || getStoredSessionUser();
  const payload = buildProfileUpdatePayload(currentUser);

  if (!Object.keys(payload).length) {
    showToast('No profile changes to save');
    closeProfileModal();
    return;
  }

  const btn = document.getElementById('profileSaveBtn');
  btn.disabled = true; btn.textContent = 'Saving...';
  try {
    const data = await apiRequest('/api/auth/me', { method: 'PATCH', body: JSON.stringify(payload) });
    authSession.user = data.user;
    persistSession();
    applySession();
    showToast('Profile saved! ✅');
    closeProfileModal();
  } catch (err) {
    showToast(err.message || 'Save failed');
  } finally {
    btn.disabled = false; btn.textContent = 'Save Changes';
  }
}

// ── TOAST ──
let toastTimer;
function showToast(msg) {
  if (typeof msg === 'string' && (
    msg.includes('Password reset email sent')
    || msg.includes('Reset email sent')
  )) {
    openChangePasswordModal();
    return;
  }
  if (typeof msg === 'string' && msg.includes('Upload photo dialog opened')) {
    triggerProfilePhotoUpload();
    return;
  }
  const t = document.getElementById('toast');
  document.getElementById('toast-msg').textContent = msg;
  t.style.transform = 'translateY(0)'; t.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.style.transform = 'translateY(80px)'; t.style.opacity = '0'; }, 3000);
}

// ── NOTIFICATIONS ──
function formatRelativeTime(value) {
  const timestamp = new Date(value);
  if (Number.isNaN(timestamp.getTime())) return 'Just now';

  const diffMs = Date.now() - timestamp.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;

  return timestamp.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function escapeHtmlText(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderNotifications(notifications = []) {
  const listEl = document.getElementById('notificationsList');
  const emptyEl = document.getElementById('notificationsEmpty');
  const summaryEl = document.getElementById('notificationsSummary');
  const badgeEl = document.getElementById('notificationsBadge');
  if (!listEl || !emptyEl || !summaryEl || !badgeEl) return;

  const unreadCount = notifications.filter((item) => !item.isRead).length;
  const totalCount = notifications.length;

  summaryEl.textContent = totalCount
    ? `${unreadCount} unread notification${unreadCount === 1 ? '' : 's'}`
    : 'No notifications yet';

  if (unreadCount > 0) {
    badgeEl.hidden = false;
    badgeEl.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
  } else {
    badgeEl.hidden = true;
    badgeEl.textContent = '0';
  }

  if (!totalCount) {
    listEl.innerHTML = '';
    emptyEl.hidden = false;
    return;
  }

  emptyEl.hidden = true;
  listEl.innerHTML = notifications.map((notification) => {
    const typeClass = notification.type ? `notif-item-${notification.type}` : '';
    const readClass = notification.isRead ? 'read' : '';
    const unreadClass = notification.isRead ? '' : 'unread';

    return `
      <div class="notif-item ${typeClass} ${unreadClass}">
        <div class="notif-dot ${readClass}"></div>
        <div class="notif-content">
          <div class="notif-title ${readClass}">${escapeHtmlText(notification.message)}</div>
          <div class="notif-time">${formatRelativeTime(notification.createdAt)}</div>
        </div>
      </div>
    `;
  }).join('');
}

async function loadNotifications() {
  try {
    const data = await apiRequest('/api/notifications');
    notificationsState = Array.isArray(data.notifications) ? data.notifications : [];
    syncSessionNotifications(notificationsState);
    renderNotifications(notificationsState);
  } catch (err) {
    if (err?.status !== 401) {
      showToast('Unable to load notifications right now.');
    }
  }
}

async function markAllRead() {
  try {
    const data = await apiRequest('/api/notifications/read-all', { method: 'PATCH' });
    notificationsState = Array.isArray(data.notifications) ? data.notifications : [];
    syncSessionNotifications(notificationsState);
    renderNotifications(notificationsState);
    showToast('All notifications marked as read');
  } catch (err) {
    showToast(err.message || 'Unable to mark notifications as read');
  }
}

// ── LIVE JOBS / APPLICATIONS / ADMIN DATA ──
function setupDashboardBindings() {
  ensureRecruiterPanels();
  bindChangePasswordTriggers();
  bindProfilePhotoTriggers();

  const jobSearch = document.getElementById('jobSearchInput');
  if (jobSearch && !jobSearch.dataset.bound) {
    jobSearch.dataset.bound = 'true';
    jobSearch.addEventListener('input', () => { loadJobs(); });
  }

  const categoryFilter = document.getElementById('jobCategoryFilter');
  if (categoryFilter && !categoryFilter.dataset.bound) {
    categoryFilter.dataset.bound = 'true';
    categoryFilter.addEventListener('change', () => { loadJobs(); });
  }

  const candidateFilter = document.getElementById('candidateRoleFilter');
  if (candidateFilter && !candidateFilter.dataset.bound) {
    candidateFilter.dataset.bound = 'true';
    candidateFilter.addEventListener('change', () => { loadTopCandidates(); });
  }
}

function ensureRecruiterPanels() {
  if ((authSession.user?.role || 'student') !== 'company') return;

  const skillsPanel = document.getElementById('panel-r-skills');
  const applicantsPanel = document.getElementById('panel-r-applicants');
  const shortlistPanel = document.getElementById('panel-r-shortlist');
  if (!skillsPanel || !applicantsPanel || !shortlistPanel) return;

  if (!skillsPanel.dataset.live) {
    skillsPanel.innerHTML = `
      <div class="panel-header flex-between">
        <div><div class="panel-title">Required <span>Skills</span></div><div class="panel-sub" id="recruiterJobsSummary">Manage real skill requirements and live job postings</div></div>
        <button class="btn btn-primary" onclick="openRecruiterJobForm()">+ Post New Job</button>
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="card-title">Current Job Postings</div>
          <div id="recruiterJobsList" style="display:flex;flex-direction:column;gap:10px;margin-top:8px"></div>
        </div>
        <div class="card">
          <div class="flex-between mb-4">
            <div class="card-title">Add / Edit Required Skills</div>
            <button class="btn btn-outline btn-sm" type="button" onclick="resetRecruiterJobForm()">Reset</button>
          </div>
          <input type="hidden" id="rJobId">
          <div class="form-group">
            <label class="form-label">Edit Existing Job</label>
            <select class="form-select" id="rJobSelect">
              <option value="">Create a new job posting</option>
            </select>
          </div>
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Job Title</label><input class="form-input" id="rJobTitle" placeholder="e.g. Frontend Developer"></div>
            <div class="form-group"><label class="form-label">Category</label><input class="form-input" id="rJobCategory" placeholder="e.g. Frontend"></div>
          </div>
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Location</label><input class="form-input" id="rJobLocation" placeholder="e.g. Bangalore, India"></div>
            <div class="form-group"><label class="form-label">Work Mode</label><select class="form-select" id="rWorkMode"><option>Remote</option><option>Hybrid</option><option>On-site</option></select></div>
          </div>
          <div class="form-group"><label class="form-label">Job Description</label><textarea class="form-textarea" id="rJobDescription" style="min-height:100px" placeholder="Describe the role, responsibilities, and expectations."></textarea></div>
          <div class="form-group"><label class="form-label">Required Skills (comma separated)</label><input class="form-input" id="rJobSkills" placeholder="React, TypeScript, CSS3, GraphQL"></div>
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Minimum Experience</label><select class="form-select" id="rJobExperience"><option value="">Not specified</option><option>0-1 Years (Fresher)</option><option>1-3 Years</option><option>3-5 Years</option><option>5+ Years</option></select></div>
            <div class="form-group"><label class="form-label">Min ATS Score</label><input class="form-input" id="rJobAtsScore" type="number" value="70" min="0" max="100"></div>
          </div>
          <div class="grid-2">
            <div class="form-group"><label class="form-label">Salary Range</label><input class="form-input" id="rJobSalary" placeholder="e.g. 8-15 LPA"></div>
            <div class="form-group"><label class="form-label">Deadline</label><input class="form-input" id="rJobDeadline" type="date"></div>
          </div>
          <div class="form-group"><label class="form-label">Status</label><select class="form-select" id="rJobStatus"><option value="active">Active</option><option value="draft">Draft</option><option value="closed">Closed</option></select></div>
          <button class="btn btn-primary w-full" id="recruiterSaveJobBtn" onclick="saveRecruiterJob()">Save Job Posting</button>
        </div>
      </div>
    `;
    skillsPanel.dataset.live = 'true';
  }

  if (!applicantsPanel.dataset.live) {
    applicantsPanel.innerHTML = `
      <div class="panel-header flex-between">
        <div><div class="panel-title">Applicants <span>List</span></div><div class="panel-sub" id="recruiterApplicantsSummary">Live applicants across your real job postings</div></div>
        <div class="flex-gap">
          <select class="form-select" id="rApplicantsJobFilter" style="width:180px"><option value="">All Jobs</option></select>
          <select class="form-select" id="rApplicantsStatusFilter" style="width:160px">
            <option value="all">All Status</option>
            <option value="applied">Applied</option>
            <option value="in_review">In Review</option>
            <option value="shortlisted">Shortlisted</option>
            <option value="interview_scheduled">Interview Scheduled</option>
            <option value="rejected">Rejected</option>
            <option value="offer">Offer</option>
          </select>
        </div>
      </div>
      <div class="card">
        <div class="table-wrap">
          <table>
            <thead><tr><th>Candidate</th><th>Role</th><th>ATS Score</th><th>Experience</th><th>Applied</th><th>Status</th><th>Action</th></tr></thead>
            <tbody id="recruiterApplicantsTableBody"></tbody>
          </table>
        </div>
      </div>
    `;
    applicantsPanel.dataset.live = 'true';
  }

  if (!shortlistPanel.dataset.live) {
    shortlistPanel.innerHTML = `
      <div class="panel-header"><div class="panel-title">Shortlist / <span>Reject</span></div><div class="panel-sub" id="recruiterReviewSummary">Review real candidates and update their status</div></div>
      <div class="tabs">
        <div class="tab active" onclick="switchTab(this,'sl-pending')">Pending Review</div>
        <div class="tab" onclick="switchTab(this,'sl-shortlisted')">Shortlisted</div>
        <div class="tab" onclick="switchTab(this,'sl-rejected')">Rejected</div>
      </div>
      <div id="sl-pending"></div>
      <div id="sl-shortlisted" style="display:none"></div>
      <div id="sl-rejected" style="display:none"></div>
    `;
    shortlistPanel.dataset.live = 'true';
  }

  const jobSelect = document.getElementById('rJobSelect');
  if (jobSelect && !jobSelect.dataset.bound) {
    jobSelect.dataset.bound = 'true';
    jobSelect.addEventListener('change', (event) => {
      const jobId = event.target.value;
      if (!jobId) {
        resetRecruiterJobForm();
        return;
      }
      openRecruiterJobForm(jobId);
    });
  }

  const applicantsJobFilter = document.getElementById('rApplicantsJobFilter');
  if (applicantsJobFilter && !applicantsJobFilter.dataset.bound) {
    applicantsJobFilter.dataset.bound = 'true';
    applicantsJobFilter.addEventListener('change', () => renderRecruiterApplicants());
  }

  const applicantsStatusFilter = document.getElementById('rApplicantsStatusFilter');
  if (applicantsStatusFilter && !applicantsStatusFilter.dataset.bound) {
    applicantsStatusFilter.dataset.bound = 'true';
    applicantsStatusFilter.addEventListener('change', () => renderRecruiterApplicants());
  }
}

function emptyStateMarkup(message) {
  return `<div class="notif-empty">${escapeHtmlText(message)}</div>`;
}

function formatCompactDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDeadline(value) {
  if (!value) return 'Open until filled';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Open until filled';

  const diff = Math.ceil((date.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  if (diff <= 0) return `Closed on ${formatCompactDate(value)}`;
  if (diff === 1) return 'Closes tomorrow';
  if (diff <= 30) return `Closes in ${diff} days`;
  return `Closes on ${formatCompactDate(value)}`;
}

function jobMatchBadge(matchPercentage) {
  if (matchPercentage === null || matchPercentage === undefined) {
    return { className: 'badge badge-blue', label: 'Live' };
  }
  if (matchPercentage >= 75) return { className: 'badge badge-green', label: `${matchPercentage}% Match` };
  if (matchPercentage >= 50) return { className: 'badge badge-yellow', label: `${matchPercentage}% Match` };
  return { className: 'badge badge-red', label: `${matchPercentage}% Match` };
}

function statusBadge(status) {
  switch (String(status || '').toLowerCase()) {
    case 'shortlisted':
      return { className: 'badge badge-green', label: 'Shortlisted' };
    case 'in_review':
      return { className: 'badge badge-yellow', label: 'In Review' };
    case 'interview_scheduled':
      return { className: 'badge badge-blue', label: 'Interview Scheduled' };
    case 'rejected':
      return { className: 'badge badge-red', label: 'Rejected' };
    case 'offer':
      return { className: 'badge badge-green', label: 'Offer' };
    default:
      return { className: 'badge badge-blue', label: 'Applied' };
  }
}

function getJobFilters() {
  return {
    search: document.getElementById('jobSearchInput')?.value.trim() || '',
    category: document.getElementById('jobCategoryFilter')?.value.trim() || 'All Categories',
  };
}

function renderJobs(jobs = []) {
  const container = document.getElementById('job-list');
  const summary = document.getElementById('jobListingsSummary');
  const badge = document.getElementById('badge-jobs');
  if (!container || !summary || !badge) return;

  badge.textContent = String(jobs.length);
  summary.textContent = jobs.length
    ? `${jobs.length} live job posting${jobs.length === 1 ? '' : 's'} available right now`
    : 'No live job postings yet. Recruiters can add jobs from the company portal.';

  if (!jobs.length) {
    container.innerHTML = emptyStateMarkup('No real jobs found yet. As soon as a recruiter posts a job, it will appear here.');
    return;
  }

  container.innerHTML = jobs.map((job) => {
    const badgeConfig = jobMatchBadge(job.matchPercentage);
    const actionHtml = (authSession.user?.role || 'student') === 'student'
      ? `<button class="btn btn-primary btn-sm" onclick="applyToJob('${escapeHtmlText(job._id)}')">Apply Now</button>`
      : '<span style="font-size:12px;color:var(--muted)">Visible to students</span>';
    const skillsHtml = (job.skills || []).map((skill) => {
      const matched = (job.matchedKeywords || []).includes(skill);
      const missing = (job.missingKeywords || []).includes(skill);
      const cls = matched ? 'match' : missing ? 'miss' : '';
      return `<span class="skill-tag ${cls}">${escapeHtmlText(skill)}</span>`;
    }).join('');

    return `
      <div class="job-card">
        <div class="job-header">
          <div>
            <div class="job-title">${escapeHtmlText(job.title)}</div>
            <div class="job-company">${escapeHtmlText([job.companyName, job.location, job.workMode].filter(Boolean).join(' · '))}</div>
          </div>
          <span class="${badgeConfig.className}">${escapeHtmlText(badgeConfig.label)}</span>
        </div>
        <div style="font-size:13px;color:var(--sub);line-height:1.6">${escapeHtml(job.description || 'No description added yet.')}</div>
        <div class="job-tags">${skillsHtml || '<span class="skill-tag">Skills coming soon</span>'}</div>
        <div class="job-footer">
          <div style="font-size:13px;color:var(--muted)">💰 ${escapeHtmlText(job.salaryRange || 'Compensation not shared')} · 📅 ${escapeHtmlText(formatDeadline(job.deadline))}</div>
          <div class="flex-gap">${actionHtml}</div>
        </div>
      </div>
    `;
  }).join('');
}

async function loadJobs() {
  try {
    const filters = getJobFilters();
    const params = new URLSearchParams();
    if (filters.search) params.set('search', filters.search);
    if (filters.category && filters.category !== 'All Categories') params.set('category', filters.category);
    const query = params.toString() ? `?${params.toString()}` : '';
    const data = await apiRequest(`/api/jobs${query}`);
    jobsState = Array.isArray(data.jobs) ? data.jobs : [];
    renderJobs(jobsState);
  } catch (err) {
    renderJobs([]);
    showToast(err.message || 'Unable to load jobs');
  }
}

async function applyToJob(jobId) {
  try {
    await apiRequest('/api/applications', {
      method: 'POST',
      body: JSON.stringify({ jobId }),
    });
    showToast('Application submitted successfully');
    await loadApplications();
    await loadNotifications();
  } catch (err) {
    showToast(err.message || 'Unable to submit application');
  }
}

function renderApplications(applications = []) {
  const summary = document.getElementById('applicationsSummary');
  const badge = document.getElementById('badge-applications');
  const tableBody = document.getElementById('applicationsTableBody');
  const timelineTitle = document.getElementById('applicationTimelineTitle');
  const timeline = document.getElementById('applicationTimeline');
  const upcoming = document.getElementById('upcomingInterviews');
  if (!summary || !badge || !tableBody || !timelineTitle || !timeline || !upcoming) return;

  const total = applications.length;
  const inReview = applications.filter((item) => ['in_review', 'interview_scheduled'].includes(item.status)).length;
  const shortlisted = applications.filter((item) => ['shortlisted', 'offer'].includes(item.status)).length;
  const rejected = applications.filter((item) => item.status === 'rejected').length;

  setText('trackTotalApplied', String(total));
  setText('trackInReview', String(inReview));
  setText('trackShortlisted', String(shortlisted));
  setText('trackRejected', String(rejected));
  badge.textContent = String(total);
  summary.textContent = total
    ? `${total} real application${total === 1 ? '' : 's'} found`
    : 'No applications yet. Apply to a live job to start tracking here.';

  if (!total) {
    tableBody.innerHTML = `<tr><td colspan="6">${emptyStateMarkup('No real applications yet.')}</td></tr>`;
    timelineTitle.textContent = 'Application Timeline';
    timeline.innerHTML = emptyStateMarkup('Apply to a job to view your application timeline.');
    upcoming.innerHTML = emptyStateMarkup('No interviews scheduled yet.');
    return;
  }

  tableBody.innerHTML = applications.map((application) => {
    const badgeConfig = statusBadge(application.status);
    return `
      <tr>
        <td><strong>${escapeHtmlText(application.companyName)}</strong></td>
        <td>${escapeHtmlText(application.jobTitle)}</td>
        <td>${escapeHtmlText(formatCompactDate(application.createdAt))}</td>
        <td><span class="${badgeConfig.className}">${escapeHtmlText(badgeConfig.label)}</span></td>
        <td>${application.interviewAt ? escapeHtmlText(formatDateTime(application.interviewAt)) : 'Pending'}</td>
        <td><span style="font-size:12px;color:var(--muted)">Tracked</span></td>
      </tr>
    `;
  }).join('');

  const latest = applications[0];
  timelineTitle.textContent = `Application Timeline — ${latest.companyName}`;
  timeline.innerHTML = (latest.timeline || []).map((step) => `
    <div class="tl-item">
      <div class="tl-dot ${escapeHtmlText(step.state)}"></div>
      <div class="tl-title">${escapeHtmlText(step.title)}</div>
      <div class="tl-sub">${escapeHtmlText(step.note || (step.at ? formatDateTime(step.at) : 'Pending'))}</div>
    </div>
  `).join('');

  const interviews = applications
    .filter((application) => application.interviewAt)
    .sort((a, b) => new Date(a.interviewAt || 0) - new Date(b.interviewAt || 0));

  upcoming.innerHTML = interviews.length
    ? interviews.map((application) => `
      <div style="background:var(--bg3);border:1px solid var(--border);border-radius:12px;padding:16px">
        <div class="flex-between">
          <div>
            <div style="font-weight:600;font-size:14px">${escapeHtmlText(application.companyName)} — ${escapeHtmlText(application.jobTitle)}</div>
            <div style="color:var(--muted);font-size:12px;margin-top:3px">${escapeHtmlText(formatDateTime(application.interviewAt))}</div>
          </div>
          <span class="badge badge-blue">Scheduled</span>
        </div>
      </div>
    `).join('')
    : emptyStateMarkup('No upcoming interviews yet.');
}

async function loadApplications() {
  try {
    const data = await apiRequest('/api/applications/me');
    applicationsState = Array.isArray(data.applications) ? data.applications : [];
    renderApplications(applicationsState);
  } catch (err) {
    renderApplications([]);
    showToast(err.message || 'Unable to load applications');
  }
}

function findNavItemForPanel(panelId) {
  return Array.from(document.querySelectorAll('.nav-item')).find((item) => (
    String(item.getAttribute('onclick') || '').includes(`showPanel('${panelId}'`)
  )) || null;
}

function recruiterJobStatusBadge(status) {
  switch (String(status || '').toLowerCase()) {
    case 'closed':
      return { className: 'badge badge-red', label: 'Closed' };
    case 'draft':
      return { className: 'badge badge-yellow', label: 'Draft' };
    default:
      return { className: 'badge badge-green', label: 'Active' };
  }
}

function recruiterApplicantFilters() {
  return {
    jobId: document.getElementById('rApplicantsJobFilter')?.value || '',
    status: document.getElementById('rApplicantsStatusFilter')?.value || 'all',
  };
}

function filterRecruiterApplications(applications = recruiterApplicationsState) {
  const { jobId, status } = recruiterApplicantFilters();
  return applications.filter((application) => {
    if (jobId && application.jobId !== jobId) return false;
    if (status && status !== 'all' && application.status !== status) return false;
    return true;
  });
}

function recruiterApplicantMeta(application) {
  return [application.university, application.degree].filter(Boolean).join(' · ');
}

function recruiterExperienceLabel(application) {
  if (application.minExperience) return application.minExperience;
  if (application.graduationYear) return `Grad ${application.graduationYear}`;
  if (application.analysesRun) return `${application.analysesRun} analysis run${application.analysesRun === 1 ? '' : 's'}`;
  return 'Not provided';
}

function syncRecruiterJobOptions() {
  const jobSelect = document.getElementById('rJobSelect');
  const applicantsFilter = document.getElementById('rApplicantsJobFilter');
  const currentFormValue = jobSelect?.value || '';
  const currentFilterValue = applicantsFilter?.value || '';

  if (jobSelect) {
    jobSelect.innerHTML = `<option value="">Create a new job posting</option>${recruiterJobsState.map((job) => `<option value="${escapeHtmlText(job._id)}">${escapeHtmlText(job.title)}</option>`).join('')}`;
    jobSelect.value = recruiterJobsState.some((job) => job._id === currentFormValue) ? currentFormValue : '';
  }

  if (applicantsFilter) {
    applicantsFilter.innerHTML = `<option value="">All Jobs</option>${recruiterJobsState.map((job) => `<option value="${escapeHtmlText(job._id)}">${escapeHtmlText(job.title)}</option>`).join('')}`;
    applicantsFilter.value = recruiterJobsState.some((job) => job._id === currentFilterValue) ? currentFilterValue : '';
  }
}

function resetRecruiterJobForm() {
  setVal('rJobId', '');
  setVal('rJobTitle', '');
  setVal('rJobCategory', '');
  setVal('rJobLocation', '');
  setVal('rWorkMode', 'Remote');
  setVal('rJobDescription', '');
  setVal('rJobSkills', '');
  setVal('rJobExperience', '');
  setVal('rJobAtsScore', '70');
  setVal('rJobSalary', '');
  setVal('rJobDeadline', '');
  setVal('rJobStatus', 'active');
  setVal('rJobSelect', '');
  const button = document.getElementById('recruiterSaveJobBtn');
  if (button) button.textContent = 'Save Job Posting';
}

function fillRecruiterJobForm(job) {
  if (!job) return;
  setVal('rJobId', job._id || '');
  setVal('rJobTitle', job.title || '');
  setVal('rJobCategory', job.category || '');
  setVal('rJobLocation', job.location || '');
  setVal('rWorkMode', job.workMode || 'Remote');
  setVal('rJobDescription', job.description || '');
  setVal('rJobSkills', Array.isArray(job.skills) ? job.skills.join(', ') : '');
  setVal('rJobExperience', job.minExperience || '');
  setVal('rJobAtsScore', String(job.minAtsScore ?? 70));
  setVal('rJobSalary', job.salaryRange || '');
  setVal('rJobDeadline', job.deadline ? new Date(job.deadline).toISOString().slice(0, 10) : '');
  setVal('rJobStatus', job.status || 'active');
  setVal('rJobSelect', job._id || '');
  const button = document.getElementById('recruiterSaveJobBtn');
  if (button) button.textContent = 'Update Job Posting';
}

function openRecruiterJobForm(jobId = '') {
  ensureRecruiterPanels();
  if (!jobId) {
    resetRecruiterJobForm();
    return;
  }

  const job = recruiterJobsState.find((entry) => entry._id === jobId);
  if (!job) {
    showToast('Selected job could not be found');
    return;
  }

  fillRecruiterJobForm(job);
}

function recruiterJobPayload() {
  return {
    title: document.getElementById('rJobTitle')?.value.trim() || '',
    category: document.getElementById('rJobCategory')?.value.trim() || '',
    location: document.getElementById('rJobLocation')?.value.trim() || '',
    workMode: document.getElementById('rWorkMode')?.value || 'Remote',
    description: document.getElementById('rJobDescription')?.value.trim() || '',
    skills: document.getElementById('rJobSkills')?.value.trim() || '',
    minExperience: document.getElementById('rJobExperience')?.value || '',
    minAtsScore: Number(document.getElementById('rJobAtsScore')?.value || 0),
    salaryRange: document.getElementById('rJobSalary')?.value.trim() || '',
    deadline: document.getElementById('rJobDeadline')?.value || '',
    status: document.getElementById('rJobStatus')?.value || 'active',
  };
}

async function saveRecruiterJob() {
  const jobId = document.getElementById('rJobId')?.value || '';
  const payload = recruiterJobPayload();

  if (!payload.title) {
    showToast('Please enter a job title');
    return;
  }

  const button = document.getElementById('recruiterSaveJobBtn');
  const originalLabel = button?.textContent || 'Save Job Posting';
  if (button) {
    button.disabled = true;
    button.textContent = jobId ? 'Updating...' : 'Saving...';
  }

  try {
    if (jobId) {
      await apiRequest(`/api/jobs/${encodeURIComponent(jobId)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      showToast('Job posting updated');
    } else {
      await apiRequest('/api/jobs', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast('Job posting created');
    }

    await loadRecruiterJobs();
    resetRecruiterJobForm();
  } catch (err) {
    showToast(err.message || 'Unable to save job posting');
  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = originalLabel;
    }
  }
}

function renderRecruiterJobs(jobs = []) {
  ensureRecruiterPanels();

  const list = document.getElementById('recruiterJobsList');
  const summary = document.getElementById('recruiterJobsSummary');
  if (!list || !summary) return;

  syncRecruiterJobOptions();

  summary.textContent = jobs.length
    ? `${jobs.length} real job posting${jobs.length === 1 ? '' : 's'} managed from your company account`
    : 'No live job postings yet. Create one to start receiving applications.';

  if (!jobs.length) {
    list.innerHTML = emptyStateMarkup('No recruiter job postings yet. Use the form to create your first live job posting.');
    resetRecruiterJobForm();
    return;
  }

  list.innerHTML = jobs.map((job) => {
    const badgeConfig = recruiterJobStatusBadge(job.status);
    return `
      <div style="background:var(--bg3);border:1px solid var(--border);border-radius:12px;padding:16px">
        <div class="flex-between mb-4">
          <div>
            <div style="font-weight:600">${escapeHtmlText(job.title)}</div>
            <div style="font-size:12px;color:var(--muted);margin-top:3px">${escapeHtmlText([job.location, job.workMode, job.category].filter(Boolean).join(' · ') || 'Job details available')}</div>
          </div>
          <span class="${badgeConfig.className}">${escapeHtmlText(badgeConfig.label)}</span>
        </div>
        <div>${(job.skills || []).map((skill) => `<span class="skill-tag">${escapeHtmlText(skill)}</span>`).join('') || '<span class="skill-tag">No skills added yet</span>'}</div>
        <div style="font-size:12px;color:var(--muted);margin-top:10px">${escapeHtmlText(`${job.applicantCount || 0} applicant${job.applicantCount === 1 ? '' : 's'} · Min ATS ${job.minAtsScore || 0}%${job.minExperience ? ` · ${job.minExperience}` : ''}`)}</div>
        <div style="display:flex;gap:8px;margin-top:12px">
          <button class="btn btn-outline btn-sm" onclick="openRecruiterJobForm('${escapeHtmlText(job._id)}')">Edit Skills</button>
          <button class="btn btn-outline btn-sm" onclick="viewApplicantsForJob('${escapeHtmlText(job._id)}')">View Applicants</button>
        </div>
      </div>
    `;
  }).join('');
}

async function loadRecruiterJobs() {
  if ((authSession.user?.role || 'student') !== 'company') return;

  ensureRecruiterPanels();
  try {
    const data = await apiRequest('/api/jobs/company');
    recruiterJobsState = Array.isArray(data.jobs) ? data.jobs : [];
    renderRecruiterJobs(recruiterJobsState);
    renderRecruiterApplicants();
  } catch (err) {
    recruiterJobsState = [];
    renderRecruiterJobs([]);
    showToast(err.message || 'Unable to load recruiter jobs');
  }
}

function viewApplicantsForJob(jobId) {
  const nav = findNavItemForPanel('r-applicants');
  const filter = document.getElementById('rApplicantsJobFilter');
  if (filter) filter.value = jobId;
  showPanel('r-applicants', nav);
  renderRecruiterApplicants();
}

function recruiterApplicantTableRows(applications = []) {
  if (!applications.length) {
    return `<tr><td colspan="7">${emptyStateMarkup('No applicants found for the selected filters yet.')}</td></tr>`;
  }

  return applications.map((application) => {
    const badgeConfig = statusBadge(application.status);
    const meta = recruiterApplicantMeta(application);
    return `
      <tr>
        <td>
          <div style="font-weight:600">${escapeHtmlText(application.candidateName)}</div>
          <div style="font-size:11px;color:var(--muted)">${escapeHtmlText(meta || application.candidateEmail || 'Profile details not available')}</div>
        </td>
        <td>${escapeHtmlText(application.jobTitle || application.targetRole || 'Not specified')}</td>
        <td><strong style="color:${application.overallScore !== null ? scoreColor(application.overallScore) : 'var(--muted)'}">${application.overallScore !== null ? `${application.overallScore}%` : 'N/A'}</strong></td>
        <td>${escapeHtmlText(recruiterExperienceLabel(application))}</td>
        <td>${escapeHtmlText(formatCompactDate(application.createdAt))}</td>
        <td><span class="${badgeConfig.className}">${escapeHtmlText(badgeConfig.label)}</span></td>
        <td><button class="btn btn-outline btn-sm" onclick="goToRecruiterReview('${escapeHtmlText(application._id)}')">Review</button></td>
      </tr>
    `;
  }).join('');
}

function renderRecruiterApplicants() {
  ensureRecruiterPanels();

  const summary = document.getElementById('recruiterApplicantsSummary');
  const tableBody = document.getElementById('recruiterApplicantsTableBody');
  const badge = document.getElementById('badge-recruiter-applicants');
  if (!summary || !tableBody || !badge) return;

  syncRecruiterJobOptions();
  const applications = filterRecruiterApplications(recruiterApplicationsState);
  badge.textContent = String(recruiterApplicationsState.length);
  summary.textContent = applications.length
    ? `${applications.length} real applicant${applications.length === 1 ? '' : 's'} match the selected filters`
    : 'No applicants match the selected filters yet.';

  tableBody.innerHTML = recruiterApplicantTableRows(applications);
}

function shortlistCardMarkup(application, mode = 'pending') {
  const meta = [application.jobTitle, recruiterApplicantMeta(application), recruiterExperienceLabel(application)].filter(Boolean).join(' · ');
  const matchedHtml = (application.matchedSkills || []).slice(0, 4).map((skill) => `<span class="skill-tag match" style="font-size:11px">${escapeHtmlText(skill)}</span>`).join('');
  const missingHtml = (application.missingSkills || []).slice(0, 4).map((skill) => `<span class="skill-tag miss" style="font-size:11px">${escapeHtmlText(skill)}</span>`).join('');
  const statusChip = statusBadge(application.status);
  const actionHtml = mode === 'pending'
    ? `
      <button class="btn btn-outline btn-sm" onclick="updateRecruiterApplicationStatus('${escapeHtmlText(application._id)}','in_review')">Review</button>
      <button class="btn btn-success btn-sm" onclick="updateRecruiterApplicationStatus('${escapeHtmlText(application._id)}','shortlisted')">Shortlist</button>
      <button class="btn btn-danger btn-sm" onclick="updateRecruiterApplicationStatus('${escapeHtmlText(application._id)}','rejected')">Reject</button>
    `
    : `<span class="${statusChip.className}">${escapeHtmlText(statusChip.label)}</span>`;

  return `
    <div class="candidate-card${recruiterReviewTargetId === application._id ? ' active' : ''}">
      <div class="c-avatar" style="background:linear-gradient(135deg,#3b82f6,#06b6d4)">${escapeHtmlText(getInitials(application.candidateName))}</div>
      <div class="c-info">
        <div class="c-name">${escapeHtmlText(application.candidateName)}</div>
        <div class="c-role">${escapeHtmlText(meta || 'Profile details not available')}</div>
        <div style="margin-top:6px">${matchedHtml || '<span class="skill-tag" style="font-size:11px">No matched skills yet</span>'}${missingHtml}</div>
      </div>
      <div class="c-score">
        <div class="c-score-val" style="color:${application.overallScore !== null ? scoreColor(application.overallScore) : 'var(--muted)'}">${application.overallScore !== null ? `${application.overallScore}%` : 'N/A'}</div>
        <div style="font-size:11px;color:var(--muted)">ATS</div>
      </div>
      <div class="c-actions">${actionHtml}</div>
    </div>
  `;
}

function renderShortlistBucket(containerId, applications, mode) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (!applications.length) {
    container.innerHTML = emptyStateMarkup(mode === 'pending'
      ? 'No candidates are waiting for review right now.'
      : mode === 'shortlisted'
        ? 'No shortlisted candidates yet.'
        : 'No rejected candidates yet.');
    return;
  }

  const sorted = [...applications].sort((a, b) => {
    if (recruiterReviewTargetId && a._id === recruiterReviewTargetId) return -1;
    if (recruiterReviewTargetId && b._id === recruiterReviewTargetId) return 1;
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });

  container.innerHTML = sorted.map((application) => shortlistCardMarkup(application, mode)).join('');
}

function renderRecruiterShortlist() {
  ensureRecruiterPanels();

  const summary = document.getElementById('recruiterReviewSummary');
  if (summary) summary.textContent = recruiterApplicationsState.length
    ? `${recruiterApplicationsState.length} real applicant${recruiterApplicationsState.length === 1 ? '' : 's'} available for recruiter decisions`
    : 'Applications will appear here as students apply to your live jobs.';

  const pending = recruiterApplicationsState.filter((application) => ['applied', 'in_review', 'interview_scheduled'].includes(application.status));
  const shortlisted = recruiterApplicationsState.filter((application) => ['shortlisted', 'offer'].includes(application.status));
  const rejected = recruiterApplicationsState.filter((application) => application.status === 'rejected');

  renderShortlistBucket('sl-pending', pending, 'pending');
  renderShortlistBucket('sl-shortlisted', shortlisted, 'shortlisted');
  renderShortlistBucket('sl-rejected', rejected, 'rejected');
}

async function loadRecruiterApplications() {
  if ((authSession.user?.role || 'student') !== 'company') return;

  ensureRecruiterPanels();
  try {
    const data = await apiRequest('/api/applications/company');
    recruiterApplicationsState = Array.isArray(data.applications) ? data.applications : [];
    renderRecruiterApplicants();
    renderRecruiterShortlist();
  } catch (err) {
    recruiterApplicationsState = [];
    renderRecruiterApplicants();
    renderRecruiterShortlist();
    showToast(err.message || 'Unable to load recruiter applications');
  }
}

function goToRecruiterReview(applicationId) {
  recruiterReviewTargetId = applicationId;
  const nav = findNavItemForPanel('r-shortlist');
  showPanel('r-shortlist', nav);
  renderRecruiterShortlist();
}

async function updateRecruiterApplicationStatus(applicationId, status) {
  try {
    await apiRequest(`/api/applications/${encodeURIComponent(applicationId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    showToast('Application status updated');
    await loadRecruiterApplications();
    await loadNotifications();
  } catch (err) {
    showToast(err.message || 'Unable to update application status');
  }
}

function renderTopCandidates(candidates = []) {
  const summary = document.getElementById('topCandidatesSummary');
  const list = document.getElementById('topCandidatesList');
  if (!summary || !list) return;

  summary.textContent = candidates.length
    ? `Showing ${candidates.length} real candidate ranking${candidates.length === 1 ? '' : 's'} from resume analyses`
    : 'Run Resume Analyzer from student accounts to build rankings here.';

  if (!candidates.length) {
    list.innerHTML = emptyStateMarkup('No ranked candidates available yet.');
    initRankCharts();
    return;
  }

  list.innerHTML = candidates.map((candidate, index) => {
    const medalClass = index === 0 ? 'gold' : index === 1 ? 'silver' : index === 2 ? 'bronze' : '';
    const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `#${index + 1}`;
    const meta = [candidate.university, candidate.degree, candidate.targetRole].filter(Boolean).join(' · ');
    return `
      <div class="rank-item">
        <div class="rank-num ${medalClass}">${medal}</div>
        <div class="c-avatar" style="background:linear-gradient(135deg,#3b82f6,#06b6d4)">${escapeHtmlText(getInitials(candidate.name))}</div>
        <div class="c-info" style="flex:1">
          <div class="c-name">${escapeHtmlText(candidate.name)}</div>
          <div class="c-role">${escapeHtmlText(meta || 'Profile details not available')}</div>
          <div style="font-size:11px;color:var(--muted);margin-top:6px">${escapeHtmlText(`${candidate.analysesRun} analysis run${candidate.analysesRun === 1 ? '' : 's'}`)}</div>
        </div>
        <div class="c-score">
          <div class="c-score-val" style="color:${scoreColor(candidate.overallScore)}">${candidate.overallScore}%</div>
          <div style="font-size:11px;color:var(--muted)">ATS</div>
        </div>
      </div>
    `;
  }).join('');

  initRankCharts();
}

async function loadTopCandidates() {
  try {
    const role = document.getElementById('candidateRoleFilter')?.value || 'all';
    const query = role && role !== 'all' ? `?role=${encodeURIComponent(role)}` : '';
    const data = await apiRequest(`/api/analytics/top-candidates${query}`);
    topCandidatesState = Array.isArray(data.candidates) ? data.candidates : [];
    renderTopCandidates(topCandidatesState);
  } catch (err) {
    topCandidatesState = [];
    renderTopCandidates([]);
    showToast(err.message || 'Unable to load candidate rankings');
  }
}

function renderAdminOverview(overview = null) {
  const stats = overview?.stats || {};
  setText('adminTotalStudents', String(stats.totalStudents || 0));
  setText('adminTotalCompanies', String(stats.totalCompanies || 0));
  setText('adminActiveJobs', String(stats.activeJobs || 0));
  setText('adminTotalApplications', String(stats.applications || 0));

  const activityEl = document.getElementById('adminRecentActivity');
  const usersEl = document.getElementById('adminUsersTable');
  if (!activityEl || !usersEl) return;

  const recentActivity = Array.isArray(overview?.recentActivity) ? overview.recentActivity : [];
  activityEl.innerHTML = recentActivity.length
    ? recentActivity.map((item, index) => `
      <div style="display:flex;justify-content:space-between;font-size:13px;padding:8px 0;${index < recentActivity.length - 1 ? 'border-bottom:1px solid var(--border);' : ''}">
        <span>${escapeHtmlText(item.message)}</span>
        <span style="color:var(--muted)">${escapeHtmlText(formatRelativeTime(item.createdAt))}</span>
      </div>
    `).join('')
    : emptyStateMarkup('No recent platform activity yet.');

  const users = Array.isArray(overview?.users) ? overview.users : [];
  usersEl.innerHTML = users.length
    ? users.map((user) => {
      const roleBadge = user.role === 'company' ? 'badge-purple' : user.role === 'admin' ? 'badge-yellow' : 'badge-blue';
      return `
        <tr>
          <td><strong>${escapeHtmlText(user.name)}</strong></td>
          <td><span class="badge ${roleBadge}">${escapeHtmlText(getRoleLabel(user.role))}</span></td>
          <td>${escapeHtmlText(user.email)}</td>
          <td><span class="badge badge-green">Active</span></td>
          <td>${escapeHtmlText(formatCompactDate(user.joinedAt))}</td>
          <td><span style="font-size:12px;color:var(--muted)">Read only</span></td>
        </tr>
      `;
    }).join('')
    : `<tr><td colspan="6">${emptyStateMarkup('No users found yet.')}</td></tr>`;

  initAdminCharts();
}

async function loadAdminOverview() {
  try {
    const data = await apiRequest('/api/admin/overview');
    adminOverviewState = data;
    renderAdminOverview(adminOverviewState);
  } catch (err) {
    adminOverviewState = null;
    renderAdminOverview(null);
    showToast(err.message || 'Unable to load admin overview');
  }
}

// ══════════════════════════════════════
//  AI FEATURES
// ══════════════════════════════════════

// ── AI RESUME ANALYSIS ──
function formatShortDate(value) {
  if (!value) return 'recently';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'recently';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function formatDateTime(value) {
  if (!value) return 'Just now';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Just now';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function getScoreBadge(score) {
  if (score >= 80) return { className: 'badge-green', label: 'Excellent' };
  if (score >= 60) return { className: 'badge-yellow', label: 'Good' };
  return { className: 'badge-red', label: 'Needs Work' };
}

function setResumeMetric(fillId, valueId, score) {
  const safeScore = Number.isFinite(Number(score)) ? Number(score) : 0;
  const fill = document.getElementById(fillId);
  const value = document.getElementById(valueId);

  if (fill) fill.style.width = `${safeScore}%`;
  if (value) value.textContent = `${safeScore}%`;
}

function updateResumeDashboard(entry) {
  const dashValue = document.getElementById('dashResumeScoreValue');
  const dashChange = document.getElementById('dashResumeScoreChange');
  const ring = document.getElementById('dashResumeScoreRing');
  const ringValue = document.getElementById('dashResumeScoreRingValue');
  const badge = document.getElementById('dashResumeScoreBadge');

  if (!entry) {
    if (dashValue) dashValue.textContent = '--';
    if (dashChange) {
      dashChange.className = 'stat-change';
      dashChange.textContent = 'Run your first analysis';
    }
    if (ring) ring.style.strokeDashoffset = String(SCORE_RING_CIRCUMFERENCE);
    if (ringValue) ringValue.textContent = '--';
    if (badge) {
      badge.className = 'badge badge-blue';
      badge.textContent = 'No analysis yet';
    }
    setResumeMetric('dashKeywordFill', 'dashKeywordValue', 0);
    setResumeMetric('dashFormatFill', 'dashFormatValue', 0);
    setResumeMetric('dashExperienceFill', 'dashExperienceValue', 0);
    setResumeMetric('dashSkillsFill', 'dashSkillsValue', 0);
    return;
  }

  const score = Number(entry.overallScore || 0);
  const badgeConfig = getScoreBadge(score);
  const dashOffset = SCORE_RING_CIRCUMFERENCE - ((Math.max(0, Math.min(100, score)) / 100) * SCORE_RING_CIRCUMFERENCE);

  if (dashValue) dashValue.textContent = String(score);
  if (dashChange) {
    dashChange.className = `stat-change ${score >= 60 ? 'up' : 'dn'}`;
    dashChange.textContent = `Last analyzed ${formatShortDate(entry.timestamp)}`;
  }
  if (ring) ring.style.strokeDashoffset = String(dashOffset);
  if (ringValue) ringValue.textContent = String(score);
  if (badge) {
    badge.className = `badge ${badgeConfig.className}`;
    badge.textContent = badgeConfig.label;
  }

  setResumeMetric('dashKeywordFill', 'dashKeywordValue', entry.keywordScore);
  setResumeMetric('dashFormatFill', 'dashFormatValue', entry.formatScore);
  setResumeMetric('dashExperienceFill', 'dashExperienceValue', entry.experienceScore);
  setResumeMetric('dashSkillsFill', 'dashSkillsValue', entry.skillsScore);
}

function renderResumeHistoryChart() {
  const canvas = document.getElementById('resumeHistoryChart');
  const meta = document.getElementById('resumeHistoryMeta');
  if (!canvas || typeof Chart === 'undefined') return;

  const entries = getResumeHistory();
  if (!entries.length) {
    if (resumeHistoryChart) {
      resumeHistoryChart.destroy();
      resumeHistoryChart = null;
    }
    if (meta) meta.textContent = 'Waiting for first analysis';
    return;
  }

  const latest = entries[entries.length - 1];
  if (meta) meta.textContent = `Latest ${latest.overallScore}/100 • ${formatDateTime(latest.timestamp)}`;

  const labels = entries.map((entry) => formatShortDate(entry.timestamp));
  const scores = entries.map((entry) => Number(entry.overallScore || 0));

  if (resumeHistoryChart) {
    resumeHistoryChart.data.labels = labels;
    resumeHistoryChart.data.datasets[0].data = scores;
    resumeHistoryChart.update();
    return;
  }

  resumeHistoryChart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'ATS Score',
        data: scores,
        borderColor: '#06b6d4',
        backgroundColor: 'rgba(6,182,212,0.16)',
        fill: true,
        pointRadius: 4,
        pointBackgroundColor: '#3b82f6',
        tension: 0.35,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
      },
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          grid: { color: '#1e2f50' },
          ticks: { color: '#64748b', font: { size: 10 } },
        },
        x: {
          grid: { display: false },
          ticks: { color: '#64748b', font: { size: 10 } },
        },
      },
    },
  });
}

function renderResumeAnalysisResult(entry) {
  const resultEl = document.getElementById('resumeResult');
  if (!resultEl || !entry) return;

  const badge = getScoreBadge(Number(entry.overallScore || 0));
  const summary = entry.summary ? escapeHtml(entry.summary) : 'No summary returned.';
  const targetRoleLine = entry.targetRole
    ? `<div style="font-size:12px;color:var(--muted);margin-bottom:8px">Target role: ${escapeHtml(entry.targetRole)}</div>`
    : '';
  const matchedSkills = entry.matchedSkills?.length
    ? `<div style="margin-bottom:10px"><div style="font-size:12px;color:var(--green);font-weight:600;margin-bottom:6px">Matched Skills</div><div>${entry.matchedSkills.map((skill) => `<span class="skill-tag match">${escapeHtml(skill)}</span>`).join('')}</div></div>`
    : '<div style="margin-bottom:10px;color:var(--muted);font-size:12px">No matched skills detected yet.</div>';
  const missingSkills = entry.missingSkills?.length
    ? `<div style="margin-bottom:14px"><div style="font-size:12px;color:var(--red);font-weight:600;margin-bottom:6px">Missing Skills</div><div>${entry.missingSkills.map((skill) => `<span class="skill-tag miss">${escapeHtml(skill)}</span>`).join('')}</div></div>`
    : '<div style="margin-bottom:14px;color:var(--muted);font-size:12px">No major skill gaps detected.</div>';
  const suggestionList = entry.suggestions?.length
    ? `<ul style="margin:14px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:8px;color:var(--sub);font-size:13px;line-height:1.5">${entry.suggestions.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
    : '<div style="margin-top:14px;color:var(--muted);font-size:13px">No suggestions returned.</div>';

  resultEl.innerHTML = `
    <div style="text-align:center;margin-bottom:20px">
      <div style="font-size:48px;font-weight:800;font-family:'Syne',sans-serif;color:${scoreColor(entry.overallScore)}">${entry.overallScore}</div>
      <div style="color:var(--muted);font-size:13px;margin-bottom:8px">Overall ATS Score</div>
      <span class="badge ${badge.className}">${badge.label}</span>
      <div style="font-size:12px;color:var(--muted);margin-top:8px">${formatDateTime(entry.timestamp)}</div>
    </div>
    ${targetRoleLine}
    <div class="section-divider"></div>
    <div class="progress-row"><span class="progress-label">Keywords</span><div class="progress-bar"><div class="progress-fill" style="width:${entry.keywordScore}%;background:var(--accent2)"></div></div><span class="progress-val">${entry.keywordScore}%</span></div>
    <div class="progress-row"><span class="progress-label">Format</span><div class="progress-bar"><div class="progress-fill" style="width:${entry.formatScore}%;background:var(--accent3)"></div></div><span class="progress-val">${entry.formatScore}%</span></div>
    <div class="progress-row"><span class="progress-label">Experience</span><div class="progress-bar"><div class="progress-fill" style="width:${entry.experienceScore}%;background:var(--green)"></div></div><span class="progress-val">${entry.experienceScore}%</span></div>
    <div class="progress-row"><span class="progress-label">Skills Match</span><div class="progress-bar"><div class="progress-fill" style="width:${entry.skillsScore}%;background:var(--yellow)"></div></div><span class="progress-val">${entry.skillsScore}%</span></div>
    <div class="section-divider"></div>
    ${matchedSkills}
    ${missingSkills}
    <div class="section-divider"></div>
    <div style="font-size:13px;color:var(--sub);line-height:1.6">${summary}</div>
    ${suggestionList}
  `;
}

function syncResumeAnalysisUI() {
  const latest = getLatestResumeHistoryEntry();
  updateResumeDashboard(latest);
  renderResumeHistoryChart();
  initDashCharts();

  if (latest) {
    renderResumeAnalysisResult(latest);
  }
}

function getResumeUploadConfig(target) {
  if (target === 'jobdesc') {
    return {
      inputId: 'cmpJDFileInput',
      textareaId: 'cmpJD',
      statusId: 'cmpJDUploadStatus',
      buttonId: 'cmpJDUploadBtn',
      clearButtonId: 'cmpJDRemoveBtn',
      defaultMessage: 'Supported formats: PDF, DOCX, TXT',
      idleButtonLabel: 'Upload Job Description',
      loadingButtonLabel: 'Uploading...',
      successToast: 'Job description uploaded successfully',
      clearedToast: 'Job description cleared',
    };
  }

  if (target === 'compare') {
    return {
      inputId: 'cmpResumeFileInput',
      textareaId: 'cmpResume',
      statusId: 'cmpResumeUploadStatus',
      buttonId: 'cmpResumeUploadBtn',
      clearButtonId: 'cmpResumeRemoveBtn',
      defaultMessage: 'Upload the same resume here to compare against a job description.',
      idleButtonLabel: 'Upload Resume',
      loadingButtonLabel: 'Uploading...',
      successToast: 'Resume uploaded successfully',
      clearedToast: 'Resume cleared',
    };
  }

  return {
    inputId: 'resumeFileInput',
    textareaId: 'resumeTextInput',
    statusId: 'resumeUploadStatus',
    buttonId: 'resumeUploadBtn',
    clearButtonId: 'resumeRemoveBtn',
    defaultMessage: 'Supported formats: PDF, DOCX, TXT',
    idleButtonLabel: 'Upload Resume',
    loadingButtonLabel: 'Uploading...',
    successToast: 'Resume uploaded successfully',
    clearedToast: 'Resume cleared',
  };
}

function openResumeFilePicker(target = 'analyzer') {
  const config = getResumeUploadConfig(target);
  const input = document.getElementById(config.inputId);
  if (input) input.click();
}

function setResumeUploadStatus(target, message, state = '') {
  const config = getResumeUploadConfig(target);
  const statusEl = document.getElementById(config.statusId);
  if (!statusEl) return;

  statusEl.textContent = message || config.defaultMessage;
  statusEl.className = `resume-upload-status${state ? ` is-${state}` : ''}`;
}

function setResumeUploadButtonState(target, loading) {
  const config = getResumeUploadConfig(target);
  const button = document.getElementById(config.buttonId);
  const clearButton = document.getElementById(config.clearButtonId);
  if (!button) return;

  button.disabled = loading;
  button.textContent = loading ? config.loadingButtonLabel : config.idleButtonLabel;
  if (clearButton) clearButton.disabled = loading || clearButton.hidden;
}

function syncUploadClearButton(target) {
  const config = getResumeUploadConfig(target);
  const textarea = document.getElementById(config.textareaId);
  const clearButton = document.getElementById(config.clearButtonId);
  if (!textarea || !clearButton) return;

  const hasContent = Boolean(textarea.value.trim());
  const showClear = Boolean(uploadedContentState[target]) && hasContent;
  clearButton.hidden = !showClear;
  clearButton.disabled = !showClear;
}

function clearUploadedContent(target = 'analyzer') {
  const config = getResumeUploadConfig(target);
  const textarea = document.getElementById(config.textareaId);
  const input = document.getElementById(config.inputId);
  if (!textarea) return;

  textarea.value = '';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  if (input) input.value = '';
  setUploadedContentState(target, false);
  setResumeUploadStatus(target, config.defaultMessage);
  syncUploadClearButton(target);
  showToast(config.clearedToast);
}

function normalizeExtractedResumeText(text) {
  return String(text || '')
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

let pdfJsLibPromise = null;
const uploadedContentState = {
  analyzer: false,
  compare: false,
  jobdesc: false,
};

function setUploadedContentState(target, isUploaded) {
  uploadedContentState[target] = Boolean(isUploaded);
}

async function getPdfJsLib() {
  if (pdfJsLibPromise) return pdfJsLibPromise;

  const loadPdfJsFrom = async (baseUrl) => {
    const pdfjsLib = await import(`${baseUrl}/legacy/build/pdf.min.mjs`);
    pdfjsLib.GlobalWorkerOptions.workerSrc = `${baseUrl}/legacy/build/pdf.worker.min.mjs`;
    return pdfjsLib;
  };

  pdfJsLibPromise = loadPdfJsFrom('https://cdn.jsdelivr.net/npm/pdfjs-dist@5.6.205')
    .catch(() => loadPdfJsFrom('https://unpkg.com/pdfjs-dist@5.6.205'))
    .catch(() => {
      pdfJsLibPromise = null;
      throw new Error('PDF reader could not be loaded right now. Check your internet connection and try again.');
    });

  return pdfJsLibPromise;
}

async function extractTextFromPdf(file) {
  const pdfjsLib = await getPdfJsLib();
  const pdfData = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjsLib.getDocument({ data: pdfData }).promise;
  const pages = [];

  for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
    const page = await pdf.getPage(pageNo);
    const content = await page.getTextContent();
    const text = content.items.map((item) => item.str || '').join(' ').trim();
    if (text) pages.push(text);
  }

  return pages.join('\n\n');
}

async function extractTextFromDocx(file) {
  if (!window.mammoth) {
    throw new Error('DOCX reader failed to load. Please refresh the page and try again.');
  }

  const result = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return result.value || '';
}

async function extractResumeTextFromFile(file) {
  const ext = String(file.name || '').split('.').pop().toLowerCase();

  if (file.type.startsWith('text/') || ['txt', 'md'].includes(ext)) {
    return file.text();
  }

  if (ext === 'pdf') {
    return extractTextFromPdf(file);
  }

  if (ext === 'docx') {
    return extractTextFromDocx(file);
  }

  throw new Error('Please upload a PDF, DOCX, or TXT file.');
}

async function handleResumeUpload(event, target = 'analyzer') {
  const file = event?.target?.files?.[0];
  if (!file) return;

  const config = getResumeUploadConfig(target);
  const textarea = document.getElementById(config.textareaId);
  if (!textarea) return;

  try {
    setResumeUploadButtonState(target, true);
    setResumeUploadStatus(target, `Reading ${file.name}...`, 'loading');

    const extracted = normalizeExtractedResumeText(await extractResumeTextFromFile(file));
    if (!extracted) {
      throw new Error('We could not extract readable text from this file. Try a clearer PDF or DOCX.');
    }

    textarea.value = extracted;
    textarea.dispatchEvent(new Event('input', { bubbles: true }));
    setUploadedContentState(target, true);
    setResumeUploadStatus(target, `${file.name} uploaded successfully`, 'success');
    syncUploadClearButton(target);
    showToast(config.successToast);
  } catch (err) {
    setResumeUploadStatus(target, err.message || 'Unable to read this file', 'error');
    syncUploadClearButton(target);
    showToast(err.message || 'Unable to upload this file');
  } finally {
    if (event?.target) event.target.value = '';
    setResumeUploadButtonState(target, false);
  }
}

async function runAIResumeAnalysis() {
  const resumeText = document.getElementById('resumeTextInput')?.value.trim();
  const targetRole = document.getElementById('targetRoleInput')?.value.trim();
  if (!resumeText) { showToast('Please paste your resume text first.'); return; }

  const btn = document.getElementById('analyzeBtn');
  const originalLabel = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<span style="display:inline-block;animation:spin 1s linear infinite">↻</span> Analyzing...';
  const resultEl = document.getElementById('resumeResult');
  resultEl.innerHTML = '<div style="text-align:center;padding:24px;color:var(--muted)">Analyzing your resume with local Ollama AI...</div>';

  try {
    const data = await apiRequest('/api/ai/analyze-resume', {
      method: 'POST',
      body: JSON.stringify({ resumeText, targetRole }),
    });
    const entry = saveResumeHistoryEntry({
      ...data.analysis,
      targetRole,
    }, data.savedAt || new Date().toISOString());
    renderResumeAnalysisResult(entry);
    updateResumeDashboard(entry);
    renderResumeHistoryChart();
    initDashCharts();
    await loadNotifications();
    showToast('Resume analysis complete');
  } catch (err) {
    resultEl.innerHTML = `<div style="color:var(--red);text-align:center;padding:20px">⚠️ ${escapeHtml(err.message || 'Analysis failed')}<br><small style="color:var(--muted)">Check that Ollama is running and model "${escapeHtml('llama3.2:1b')}" is available locally.</small></div>`;
  } finally {
    btn.disabled = false; btn.innerHTML = originalLabel;
  }
}

function scoreColor(s) {
  if (s >= 80) return 'var(--green)';
  if (s >= 60) return 'var(--yellow)';
  return 'var(--red)';
}

function comparisonBarColor(score) {
  if (score > 75) return 'var(--green)';
  if (score >= 50) return 'var(--yellow)';
  return 'var(--red)';
}

// ── ATS COMPARISON ──
async function runAtsComparison() {
  const resumeText = document.getElementById('cmpResume')?.value.trim();
  const jobDesc    = document.getElementById('cmpJD')?.value.trim();
  if (!resumeText || !jobDesc) { showToast('Please paste both resume text and job description.'); return; }

  const btn = document.getElementById('compareBtn');
  const originalLabel = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span style="display:inline-block;animation:spin 1s linear infinite">↻</span> Comparing...';
  }

  showToast('Running ATS comparison...');
  try {
    const data = await apiRequest('/api/ai/match-jobs', {
      method: 'POST',
      body: JSON.stringify({ resumeText, jobDescription: jobDesc }),
    });
    const comparison = data.comparison || {};
    const matchPercentage = Number(comparison.matchPercentage || 0);
    const matchedKeywords = Array.isArray(comparison.matchedKeywords) ? comparison.matchedKeywords : [];
    const missingKeywords = Array.isArray(comparison.missingKeywords) ? comparison.missingKeywords : [];
    const improvements = Array.isArray(comparison.improvements) ? comparison.improvements : [];
    const recommendation = comparison.recommendation || 'No recommendation available.';
    const verdict = matchPercentage > 75 ? 'Strong Match' : matchPercentage >= 50 ? 'Moderate Match' : 'Weak Match';
    const progressColor = comparisonBarColor(matchPercentage);

    document.getElementById('cmpOverall').textContent = `${matchPercentage}%`;
    document.getElementById('cmpOverall').style.color = progressColor;
    document.getElementById('cmpKeyword').textContent = matchedKeywords.length;
    document.getElementById('cmpGap').textContent = missingKeywords.length;
    document.getElementById('cmpVerdict').textContent = verdict;
    document.getElementById('cmpVerdict').className = `badge ${matchPercentage > 75 ? 'badge-green' : matchPercentage >= 50 ? 'badge-yellow' : 'badge-red'}`;
    document.getElementById('cmpGapLabel').textContent = 'Keywords to add';
    document.getElementById('cmpProgressFill').style.width = `${matchPercentage}%`;
    document.getElementById('cmpProgressFill').style.background = progressColor;
    document.getElementById('cmpProgressLabel').textContent = `${matchPercentage}% match based on keyword and skills alignment`;

    document.getElementById('cmpSkills').innerHTML = `
      <div style="margin-bottom:14px">
        <div style="font-size:12px;color:var(--green);font-weight:600;margin-bottom:6px">Matched Keywords</div>
        <div>${matchedKeywords.length ? matchedKeywords.map((s) => `<span class="skill-tag match">${escapeHtml(s)}</span>`).join('') : '<span style="color:var(--muted)">No strong matches found.</span>'}</div>
      </div>
      <div>
        <div style="font-size:12px;color:var(--red);font-weight:600;margin-bottom:6px">Missing Keywords</div>
        <div>${missingKeywords.length ? missingKeywords.map((s) => `<span class="skill-tag miss">${escapeHtml(s)}</span>`).join('') : '<span style="color:var(--muted)">No missing keywords detected.</span>'}</div>
      </div>
    `;
    document.getElementById('cmpRecommendation').innerHTML = `<p style="margin:0;color:var(--sub);line-height:1.6">${escapeHtml(recommendation)}</p>`;
    document.getElementById('cmpRecs').innerHTML = improvements.length
      ? `<ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:8px;color:var(--sub);line-height:1.5">${improvements.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`
      : '<div style="color:var(--muted)">No suggested improvements available.</div>';
    showToast('ATS comparison complete');
  } catch (err) {
    showToast('Error: ' + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalLabel;
    }
  }
}

// ── AI INTERVIEW PRACTICE ──
function getCareerStageLabel(stage = '') {
  return CAREER_STAGE_LABELS[String(stage || '').trim()] || 'Current Stage';
}

function getGuidanceDemandBadge(level = '') {
  const normalized = String(level || '').trim().toLowerCase();
  if (normalized === 'high') return 'badge-green';
  if (normalized === 'emerging') return 'badge-purple';
  return 'badge-yellow';
}

function normalizeCareerGuidanceSession(session = {}) {
  if (!session || typeof session !== 'object') return null;

  return {
    _id: String(session._id || session.id || ''),
    educationStage: String(session.educationStage || '').trim(),
    favoriteSubjects: Array.isArray(session.favoriteSubjects)
      ? session.favoriteSubjects.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    interests: Array.isArray(session.interests)
      ? session.interests.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    strengths: Array.isArray(session.strengths)
      ? session.strengths.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    goals: String(session.goals || '').trim(),
    workStyle: String(session.workStyle || '').trim(),
    budget: String(session.budget || '').trim(),
    notes: String(session.notes || '').trim(),
    profileSummary: String(session.profileSummary || '').trim(),
    bestMatchHeadline: String(session.bestMatchHeadline || '').trim(),
    recommendedPaths: Array.isArray(session.recommendedPaths)
      ? session.recommendedPaths.map((item) => ({
        title: String(item?.title || '').trim(),
        whyItFits: String(item?.whyItFits || '').trim(),
        educationRoute: String(item?.educationRoute || '').trim(),
        marketDemand: String(item?.marketDemand || '').trim(),
        futureOutlook: String(item?.futureOutlook || '').trim(),
        salaryRange: String(item?.salaryRange || '').trim(),
        nextStep: String(item?.nextStep || '').trim(),
      })).filter((item) => item.title)
      : [],
    marketPulse: Array.isArray(session.marketPulse)
      ? session.marketPulse.map((item) => ({
        career: String(item?.career || '').trim(),
        demandLevel: String(item?.demandLevel || '').trim(),
        futureOutlook: String(item?.futureOutlook || '').trim(),
        whyGrowing: String(item?.whyGrowing || '').trim(),
      })).filter((item) => item.career)
      : [],
    roadmap: Array.isArray(session.roadmap)
      ? session.roadmap.map((item) => ({
        phase: String(item?.phase || '').trim(),
        actions: Array.isArray(item?.actions)
          ? item.actions.map((action) => String(action || '').trim()).filter(Boolean)
          : [],
      })).filter((item) => item.phase)
      : [],
    nextActions: Array.isArray(session.nextActions)
      ? session.nextActions.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    avoidMistakes: Array.isArray(session.avoidMistakes)
      ? session.avoidMistakes.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    prioritySkills: Array.isArray(session.prioritySkills)
      ? session.prioritySkills.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    realityCheck: String(session.realityCheck || '').trim(),
    decisionBreakdown: {
      title: String(session.decisionBreakdown?.title || '').trim(),
      summary: String(session.decisionBreakdown?.summary || '').trim(),
      blocks: Array.isArray(session.decisionBreakdown?.blocks)
        ? session.decisionBreakdown.blocks
          .map((block) => ({
            label: String(block?.label || '').trim(),
            items: Array.isArray(block?.items)
              ? block.items.map((item) => String(item || '').trim()).filter(Boolean)
              : [],
          }))
          .filter((block) => block.label)
        : [],
    },
    createdAt: session.createdAt || new Date().toISOString(),
    updatedAt: session.updatedAt || session.createdAt || new Date().toISOString(),
  };
}

function setCareerGuidanceStatus(message = '', state = '') {
  const statusEl = document.getElementById('careerGuidanceStatus');
  if (!statusEl) return;
  statusEl.textContent = message || 'Example: I completed 10th, like maths and computers, and want a future-proof career with good demand.';
  statusEl.className = `career-guidance-status${state ? ` is-${state}` : ''}`;
}

function renderGuidanceList(items = [], emptyMessage = 'No details available yet.') {
  if (!items.length) {
    return `<div class="career-guidance-empty-state">${escapeHtmlText(emptyMessage)}</div>`;
  }

  return `<ul class="guidance-list">${items.map((item) => `<li>${escapeHtmlText(item)}</li>`).join('')}</ul>`;
}

function renderCareerDecisionBreakdown(breakdown = {}) {
  const blocks = Array.isArray(breakdown?.blocks) ? breakdown.blocks.filter((block) => block.label) : [];

  if (!blocks.length && !breakdown?.summary) {
    return '<div class="career-guidance-empty-state">Decision breakdown will appear after a plan is generated.</div>';
  }

  const blockHtml = blocks.length
    ? blocks.map((block) => `
      <div class="guidance-breakdown-card">
        <div class="guidance-deep-title">${escapeHtmlText(block.label)}</div>
        ${renderGuidanceList(block.items, 'No details available for this input signal.')}
      </div>
    `).join('')
    : '<div class="career-guidance-empty-state">No detailed reasoning blocks available.</div>';

  return `
    <div class="guidance-breakdown-panel">
      <div class="guidance-breakdown-head">
        <div>
          <div class="guidance-eyebrow">${escapeHtmlText(breakdown.title || 'Why This Was Chosen')}</div>
          <p>${escapeHtml(breakdown.summary || 'The recommendation is based on your profile inputs plus current market signals.')}</p>
        </div>
      </div>
      <div class="guidance-breakdown-grid">${blockHtml}</div>
    </div>
  `;
}

function normalizeCareerGuidanceDetail(detail = {}) {
  if (!detail || typeof detail !== 'object') return null;

  return {
    topicTitle: String(detail.topicTitle || '').trim(),
    topicType: String(detail.topicType || '').trim(),
    focus: String(detail.focus || '').trim(),
    headline: String(detail.headline || detail.topicTitle || 'Topic Detail').trim(),
    summary: String(detail.summary || '').trim(),
    sections: Array.isArray(detail.sections)
      ? detail.sections
        .map((section) => ({
          heading: String(section?.heading || '').trim(),
          bullets: Array.isArray(section?.bullets)
            ? section.bullets.map((item) => String(item || '').trim()).filter(Boolean)
            : [],
        }))
        .filter((section) => section.heading)
      : [],
    nextSteps: Array.isArray(detail.nextSteps)
      ? detail.nextSteps.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    cautionPoints: Array.isArray(detail.cautionPoints)
      ? detail.cautionPoints.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
  };
}

function getCareerTopicActionKey(sessionId, topicType, topicTitle, focus) {
  return [String(sessionId || ''), String(topicType || ''), String(topicTitle || ''), String(focus || '')].join('::');
}

function renderCareerTopicAction(sectionType, topicTitle, focus, label, variant = 'btn btn-outline btn-sm') {
  const sessionId = careerGuidanceState.latest?._id || careerGuidanceDetailState.sessionId || '';
  const requestKey = getCareerTopicActionKey(sessionId, sectionType, topicTitle, focus);
  const isActive = careerGuidanceDetailState.activeKey && careerGuidanceDetailState.activeKey === requestKey;
  return `<button class="${variant}${isActive ? ' is-active' : ''}" type="button" data-topic-type="${escapeHtmlText(sectionType)}" data-topic-title="${escapeHtmlText(topicTitle)}" data-focus="${escapeHtmlText(focus)}" onclick="handleCareerTopicAction(this)">${escapeHtmlText(label)}</button>`;
}

function syncActiveCareerTopicButtons() {
  const container = document.getElementById('careerGuidanceResult');
  const sessionId = careerGuidanceState.latest?._id || careerGuidanceDetailState.sessionId || '';
  if (!container || !sessionId) return;

  container.querySelectorAll('[data-topic-type][data-topic-title][data-focus]').forEach((button) => {
    const requestKey = getCareerTopicActionKey(
      sessionId,
      button.dataset.topicType,
      button.dataset.topicTitle,
      button.dataset.focus,
    );

    button.classList.toggle('is-active', careerGuidanceDetailState.activeKey === requestKey);
  });
}

function renderCareerTopicDetailPanel() {
  const panelEl = document.getElementById('careerTopicDetailPanel');
  if (!panelEl) return;
  syncActiveCareerTopicButtons();

  if (careerGuidanceDetailState.loading) {
    panelEl.innerHTML = '<div class="career-guidance-empty-state">Loading topic detail from backend...</div>';
    return;
  }

  const detail = careerGuidanceDetailState.detail;
  if (!detail) {
    panelEl.innerHTML = '<div class="career-guidance-empty-state">Tap any topic button below to open a detailed backend-powered explanation.</div>';
    return;
  }

  const sectionBlocks = detail.sections.length
    ? detail.sections.map((section) => `
      <div class="guidance-deep-section">
        <div class="guidance-deep-title">${escapeHtmlText(section.heading)}</div>
        ${renderGuidanceList(section.bullets, 'No points available for this section.')}
      </div>
    `).join('')
    : '<div class="career-guidance-empty-state">No sections available yet.</div>';

  panelEl.innerHTML = `
    <div class="guidance-deep-head">
      <div>
        <div class="guidance-eyebrow">Topic Detail</div>
        <h4>${escapeHtmlText(detail.headline || detail.topicTitle || 'Topic Detail')}</h4>
        <p>${escapeHtml(detail.summary || 'No summary available for this topic.')}</p>
      </div>
      <div class="guidance-meta">
        <span class="badge badge-blue">${escapeHtmlText(detail.topicType || 'detail')}</span>
        ${detail.focus ? `<span class="badge badge-purple">${escapeHtmlText(detail.focus)}</span>` : ''}
      </div>
    </div>
    <div class="guidance-deep-grid">${sectionBlocks}</div>
    <div class="guidance-note-grid" style="margin-top:16px">
      <div class="guidance-note-block">
        <div class="guidance-section-title">Next Steps</div>
        ${renderGuidanceList(detail.nextSteps, 'No next steps available yet.')}
      </div>
      <div class="guidance-note-block">
        <div class="guidance-section-title">Caution Points</div>
        ${renderGuidanceList(detail.cautionPoints, 'No caution points available yet.')}
      </div>
    </div>
  `;
}

async function loadCareerTopicDetail(topicType, topicTitle, focus = 'overview', options = {}) {
  const session = careerGuidanceState.latest;
  if (!session?._id || !topicType || !topicTitle) return;

  const requestKey = getCareerTopicActionKey(session._id, topicType, topicTitle, focus);
  if (!options.force && careerGuidanceDetailState.activeKey === requestKey && careerGuidanceDetailState.detail) {
    renderCareerTopicDetailPanel();
    return;
  }

  careerGuidanceDetailState.loading = true;
  careerGuidanceDetailState.activeKey = requestKey;
  careerGuidanceDetailState.sessionId = String(session._id);
  renderCareerTopicDetailPanel();

  try {
    const data = await apiRequest('/api/ai/career-guidance-topic-detail', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: session._id,
        topicType,
        topicTitle,
        focus,
      }),
    });

    careerGuidanceDetailState.detail = normalizeCareerGuidanceDetail(data.detail);
  } catch (err) {
    careerGuidanceDetailState.detail = {
      topicTitle,
      topicType,
      focus,
      headline: 'Detail unavailable',
      summary: err.message || 'Unable to load this topic detail right now.',
      sections: [],
      nextSteps: [],
      cautionPoints: [],
    };
    showToast(err.message || 'Unable to load topic detail');
  } finally {
    careerGuidanceDetailState.loading = false;
    renderCareerTopicDetailPanel();
  }
}

function handleCareerTopicAction(button) {
  const topicType = String(button?.dataset?.topicType || '').trim();
  const topicTitle = String(button?.dataset?.topicTitle || '').trim();
  const focus = String(button?.dataset?.focus || 'overview').trim();
  if (!topicType || !topicTitle) return;
  loadCareerTopicDetail(topicType, topicTitle, focus);
}

function renderCareerGuidanceHistory() {
  const listEl = document.getElementById('careerGuidanceHistoryList');
  const metaEl = document.getElementById('careerGuidanceHistoryMeta');
  if (!listEl || !metaEl) return;

  const history = Array.isArray(careerGuidanceState.history) ? careerGuidanceState.history : [];
  metaEl.textContent = `${history.length} plan${history.length === 1 ? '' : 's'}`;

  if (!history.length) {
    listEl.innerHTML = '<div class="career-guidance-empty-state">No saved career guidance plans yet. Generate one and it will appear here.</div>';
    return;
  }

  listEl.innerHTML = history.map((session) => `
    <button class="career-guidance-history-item${careerGuidanceState.latest?._id === session._id ? ' active' : ''}" type="button" onclick="openCareerGuidanceSession('${escapeHtmlText(session._id)}')">
      <div class="career-guidance-history-head">
        <div>
          <div class="career-guidance-history-title">${escapeHtmlText(session.bestMatchHeadline || session.recommendedPaths[0]?.title || 'Career Guidance Plan')}</div>
          <div class="career-guidance-history-meta">${escapeHtmlText(getCareerStageLabel(session.educationStage))} • ${escapeHtmlText(formatDateTime(session.updatedAt || session.createdAt))}</div>
        </div>
        <span class="badge badge-blue">${escapeHtmlText(`${session.recommendedPaths.length} option${session.recommendedPaths.length === 1 ? '' : 's'}`)}</span>
      </div>
      <div class="career-guidance-history-summary">${escapeHtmlText(session.profileSummary || 'Saved guidance plan')}</div>
    </button>
  `).join('');
}

function renderCareerGuidanceResult(session = careerGuidanceState.latest) {
  const resultEl = document.getElementById('careerGuidanceResult');
  if (!resultEl) return;

  if (!session) {
    resultEl.className = 'career-guidance-empty';
    resultEl.innerHTML = '<div class="career-guidance-empty">Choose your stage, add your interests and strengths, then generate a career plan to see suggested paths, demand signals, and roadmap steps here.</div>';
    return;
  }

  resultEl.className = 'career-guidance-result';

  const topPath = session.recommendedPaths[0] || null;
  const heroBadges = [
    `<span class="badge badge-blue">${escapeHtmlText(getCareerStageLabel(session.educationStage))}</span>`,
    topPath?.marketDemand ? `<span class="badge ${getGuidanceDemandBadge(topPath.marketDemand)}">${escapeHtmlText(`${topPath.marketDemand} Demand`)}</span>` : '',
    `<span class="badge badge-purple">${escapeHtmlText(formatDateTime(session.updatedAt || session.createdAt))}</span>`,
  ].filter(Boolean).join('');

  const pathCards = session.recommendedPaths.length
    ? session.recommendedPaths.map((path) => `
      <div class="guidance-path-card">
        <div class="guidance-path-top">
          <div class="guidance-path-title">${escapeHtmlText(path.title)}</div>
          <span class="badge ${getGuidanceDemandBadge(path.marketDemand)}">${escapeHtmlText(path.marketDemand || 'Medium')}</span>
        </div>
        <div class="guidance-path-copy">${escapeHtml(path.whyItFits || 'No fit summary returned.')}</div>
        <div class="guidance-path-meta"><strong>Route:</strong> ${escapeHtmlText(path.educationRoute || '--')}</div>
        <div class="guidance-path-meta"><strong>Future:</strong> ${escapeHtmlText(path.futureOutlook || '--')}</div>
        <div class="guidance-path-meta"><strong>Salary:</strong> ${escapeHtmlText(path.salaryRange || 'Indicative only')}</div>
        <div class="guidance-path-meta"><strong>Next step:</strong> ${escapeHtmlText(path.nextStep || '--')}</div>
        <div class="guidance-action-row">
          ${renderCareerTopicAction('path', path.title, 'overview', 'Deep Dive')}
          ${renderCareerTopicAction('path', path.title, 'study-route', 'Study Route')}
          ${renderCareerTopicAction('path', path.title, 'jobs-future', 'Jobs & Future')}
        </div>
      </div>
    `).join('')
    : '<div class="career-guidance-empty-state">No recommended paths returned yet.</div>';

  const marketCards = session.marketPulse.length
    ? session.marketPulse.map((item) => `
      <div class="guidance-market-card">
        <div class="guidance-market-head">
          <div class="guidance-market-title">${escapeHtmlText(item.career)}</div>
          <span class="badge ${getGuidanceDemandBadge(item.demandLevel)}">${escapeHtmlText(item.demandLevel || 'Medium')}</span>
        </div>
        <div class="guidance-market-copy">${escapeHtml(item.whyGrowing || 'Demand rationale not available.')}</div>
        <div class="guidance-market-foot">${escapeHtmlText(item.futureOutlook || 'Future outlook not available.')}</div>
        <div class="guidance-action-row">
          ${renderCareerTopicAction('market', item.career, 'why-demand', 'Why Demand')}
          ${renderCareerTopicAction('market', item.career, 'future-scope', 'Future Scope')}
        </div>
      </div>
    `).join('')
    : '<div class="career-guidance-empty-state">No market pulse available.</div>';

  const roadmapBlocks = session.roadmap.length
    ? session.roadmap.map((phase) => `
      <div class="guidance-roadmap-phase">
        <strong>${escapeHtmlText(phase.phase)}</strong>
        ${renderGuidanceList(phase.actions, 'No roadmap actions added for this phase.')}
        <div class="guidance-action-row" style="padding-left:8px;margin-top:12px">
          ${renderCareerTopicAction('roadmap', phase.phase, 'phase-detail', 'Detailed Steps')}
        </div>
      </div>
    `).join('')
    : '<div class="career-guidance-empty-state">No roadmap returned yet.</div>';

  const skillChips = session.prioritySkills.length
    ? `<div class="guidance-chip-wrap">${session.prioritySkills.map((skill) => renderCareerTopicAction('skill', skill, 'skill-detail', skill, 'guidance-chip-button')).join('')}</div>`
    : '<div class="career-guidance-empty-state">Priority skills will appear here.</div>';
  const whyChosenHtml = renderCareerDecisionBreakdown(session.decisionBreakdown);

  resultEl.innerHTML = `
    <div class="guidance-hero">
      <div>
        <div class="guidance-eyebrow">Career Direction</div>
        <h3>${escapeHtmlText(session.bestMatchHeadline || topPath?.title || 'Career Guidance Plan')}</h3>
        <p>${escapeHtml(session.profileSummary || 'No summary returned yet.')}</p>
      </div>
      <div class="guidance-meta">${heroBadges}</div>
    </div>

    <div class="career-guidance-section">
      <div class="guidance-section-title">Why This Was Chosen</div>
      ${whyChosenHtml}
    </div>

    <div class="career-guidance-section">
      <div class="guidance-section-title">Priority Skills</div>
      ${skillChips}
    </div>

    <div class="career-guidance-section">
      <div class="guidance-section-title">Topic Deep Dive</div>
      <div id="careerTopicDetailPanel" class="guidance-deep-panel"></div>
    </div>

    <div class="career-guidance-section">
      <div class="guidance-section-title">Recommended Paths</div>
      <div class="guidance-path-grid">${pathCards}</div>
    </div>

    <div class="career-guidance-section">
      <div class="guidance-section-title">Market Pulse</div>
      <div class="guidance-market-grid">${marketCards}</div>
    </div>

    <div class="career-guidance-section">
      <div class="guidance-section-title">Roadmap Builder</div>
      <div class="guidance-roadmap">${roadmapBlocks}</div>
    </div>

    <div class="guidance-note-grid">
      <div class="guidance-note-block">
        <div class="guidance-section-title">Do Next</div>
        ${renderGuidanceList(session.nextActions, 'Next action list not available yet.')}
      </div>
      <div class="guidance-note-block">
        <div class="guidance-section-title">Avoid / Think First</div>
        ${renderGuidanceList(session.avoidMistakes, 'No caution notes available yet.')}
      </div>
    </div>

    <div class="guidance-reality-check">${escapeHtml(session.realityCheck || 'Reality check: pick a path that matches your interest, stage, and consistency. Market demand matters, but steady execution matters more.')}</div>
  `;

  if (careerGuidanceDetailState.sessionId !== String(session._id)) {
    careerGuidanceDetailState = { sessionId: String(session._id), detail: null, loading: false, activeKey: '' };
  }

  renderCareerTopicDetailPanel();
  syncActiveCareerTopicButtons();

  if (!careerGuidanceDetailState.detail && topPath?.title) {
    loadCareerTopicDetail('path', topPath.title, 'overview', { force: true });
  }
}

function openCareerGuidanceSession(sessionId) {
  const session = careerGuidanceState.history.find((item) => String(item._id) === String(sessionId));
  if (!session) {
    showToast('Saved career guidance plan could not be found.');
    return;
  }

  careerGuidanceState.latest = session;
  renderCareerGuidanceHistory();
  renderCareerGuidanceResult(session);
}

function upsertCareerGuidanceSession(session) {
  const normalized = normalizeCareerGuidanceSession(session);
  if (!normalized) return null;

  const existingIndex = careerGuidanceState.history.findIndex((item) => String(item._id) === String(normalized._id));
  if (existingIndex >= 0) {
    careerGuidanceState.history[existingIndex] = normalized;
  } else {
    careerGuidanceState.history.unshift(normalized);
  }

  careerGuidanceState.history.sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
  careerGuidanceState.history = careerGuidanceState.history.slice(0, 8);
  return normalized;
}

async function loadCareerGuidanceHistory(force = false) {
  if ((authSession.user?.role || 'student') === 'company') return;
  if (careerGuidanceState.loaded && !force) {
    renderCareerGuidanceHistory();
    renderCareerGuidanceResult(careerGuidanceState.latest);
    return;
  }

  try {
    const data = await apiRequest('/api/ai/career-guidance-history');
    const history = Array.isArray(data.history)
      ? data.history.map(normalizeCareerGuidanceSession).filter(Boolean)
      : [];

    careerGuidanceState.history = history;
    const currentId = careerGuidanceState.latest?._id;
    careerGuidanceState.latest = currentId
      ? history.find((item) => String(item._id) === String(currentId)) || history[0] || null
      : history[0] || null;
    careerGuidanceState.loaded = true;

    renderCareerGuidanceHistory();
    renderCareerGuidanceResult(careerGuidanceState.latest);
  } catch (err) {
    renderCareerGuidanceHistory();
    renderCareerGuidanceResult(careerGuidanceState.latest);
    showToast(err.message || 'Unable to load saved career guidance plans');
  }
}

async function applyCareerGuidancePreset(stage) {
  const stageEl = document.getElementById('careerEducationStage');
  if (stageEl) stageEl.value = stage;

  const setValue = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.value = value;
  };

  try {
    const data = await apiRequest(`/api/ai/career-guidance-preset/${encodeURIComponent(stage)}`);
    const preset = data?.preset || {};

    setValue('careerFavoriteSubjects', preset.favoriteSubjects || '');
    setValue('careerInterests', preset.interests || '');
    setValue('careerStrengths', preset.strengths || '');
    setValue('careerGoals', preset.goals || '');
    if (preset.workStyle) setValue('careerWorkStyle', preset.workStyle);
    if (preset.budget) setValue('careerBudget', preset.budget);

    setCareerGuidanceStatus(preset.helperText || `${getCareerStageLabel(stage)} preset loaded. You can edit the details before generating guidance.`, 'success');
    showToast('Career guidance preset loaded');
  } catch (err) {
    setCareerGuidanceStatus(err.message || 'Unable to load preset right now.', 'error');
    showToast(err.message || 'Unable to load preset');
  }
}

async function runCareerGuidance() {
  const educationStage = String(document.getElementById('careerEducationStage')?.value || '').trim();
  const favoriteSubjects = String(document.getElementById('careerFavoriteSubjects')?.value || '').trim();
  const interests = String(document.getElementById('careerInterests')?.value || '').trim();
  const strengths = String(document.getElementById('careerStrengths')?.value || '').trim();
  const goals = String(document.getElementById('careerGoals')?.value || '').trim();
  const workStyle = String(document.getElementById('careerWorkStyle')?.value || '').trim();
  const budget = String(document.getElementById('careerBudget')?.value || '').trim();
  const notes = String(document.getElementById('careerNotes')?.value || '').trim();

  if (!educationStage) {
    showToast('Please choose your current education stage.');
    return;
  }

  if (!interests && !strengths && !goals) {
    showToast('Please add at least interests, strengths, or a career goal.');
    return;
  }

  const btn = document.getElementById('careerGuidanceBtn');
  const resultEl = document.getElementById('careerGuidanceResult');
  const originalLabel = btn?.innerHTML || 'Generate Career Guidance';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = 'Building Plan...';
  }

  setCareerGuidanceStatus('Generating your career guidance plan...', 'loading');
  if (resultEl) {
    resultEl.className = 'career-guidance-empty';
    resultEl.innerHTML = '<div class="career-guidance-empty">Building your personalized guidance plan...</div>';
  }

  try {
    const data = await apiRequest('/api/ai/career-guidance', {
      method: 'POST',
      body: JSON.stringify({
        educationStage,
        favoriteSubjects,
        interests,
        strengths,
        goals,
        workStyle,
        budget,
        notes,
      }),
    });

    const session = upsertCareerGuidanceSession(data.guidance);
    if (!session) {
      throw new Error('Career guidance response could not be processed.');
    }

    careerGuidanceState.latest = session;
    careerGuidanceState.loaded = true;
    renderCareerGuidanceHistory();
    renderCareerGuidanceResult(session);
    setCareerGuidanceStatus(`Career plan ready for ${getCareerStageLabel(educationStage)}.`, 'success');
    await loadNotifications();
    showToast('Career guidance generated');
  } catch (err) {
    setCareerGuidanceStatus(err.message || 'Unable to generate career guidance right now.', 'error');
    if (resultEl) {
      resultEl.innerHTML = `<div class="career-guidance-empty" style="color:var(--red)">Error: ${escapeHtml(err.message || 'Unable to generate career guidance right now.')}<br><small style="color:var(--muted)">Please refresh the page or restart the backend and try again.</small></div>`;
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalLabel;
    }
  }
}

function normalizeInterviewRound(round = {}) {
  return {
    _id: String(round._id || round.id || ''),
    question: String(round.question || '').trim(),
    answer: String(round.answer || '').trim(),
    feedback: String(round.feedback || '').trim(),
    score: round.score === null || round.score === undefined || Number.isNaN(Number(round.score))
      ? null
      : Number(round.score),
    askedAt: round.askedAt || '',
    answeredAt: round.answeredAt || '',
  };
}

function normalizeInterviewSessionState(session = {}) {
  if (!session || typeof session !== 'object') return null;

  const rounds = Array.isArray(session.rounds) ? session.rounds.map(normalizeInterviewRound) : [];
  const answeredCount = Number.isFinite(Number(session.answeredCount))
    ? Number(session.answeredCount)
    : rounds.filter((round) => round.answer).length;
  const questionsAsked = Number.isFinite(Number(session.questionsAsked))
    ? Number(session.questionsAsked)
    : rounds.length;

  return {
    _id: String(session._id || session.id || ''),
    targetRole: String(session.targetRole || '').trim(),
    focus: String(session.focus || 'General Mix').trim() || 'General Mix',
    durationMinutes: Number(session.durationMinutes || 15),
    specificSkills: Array.isArray(session.specificSkills)
      ? session.specificSkills.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    jobDescription: String(session.jobDescription || '').trim(),
    jobUrl: String(session.jobUrl || '').trim(),
    intro: String(session.intro || '').trim(),
    status: String(session.status || 'active').trim() || 'active',
    maxQuestions: Number(session.maxQuestions || Math.max(questionsAsked, 1)),
    questionsAsked,
    answeredCount,
    rounds,
    latestFeedback: String(session.latestFeedback || '').trim(),
    averageScore: session.averageScore === null || session.averageScore === undefined || Number.isNaN(Number(session.averageScore))
      ? null
      : Number(session.averageScore),
    finalScore: session.finalScore === null || session.finalScore === undefined || Number.isNaN(Number(session.finalScore))
      ? null
      : Number(session.finalScore),
    strengths: Array.isArray(session.strengths)
      ? session.strengths.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    improvements: Array.isArray(session.improvements)
      ? session.improvements.map((item) => String(item || '').trim()).filter(Boolean)
      : [],
    summary: String(session.summary || '').trim(),
    createdAt: session.createdAt || '',
    updatedAt: session.updatedAt || session.createdAt || '',
  };
}

function applyInterviewPracticeTab(tab = 'start') {
  interviewPracticeState.activeTab = tab === 'history' ? 'history' : 'start';
  const startPane = document.getElementById('interviewPracticeStart');
  const historyPane = document.getElementById('interviewPracticeHistory');
  if (startPane) startPane.hidden = interviewPracticeState.activeTab !== 'start';
  if (historyPane) historyPane.hidden = interviewPracticeState.activeTab !== 'history';

  document.querySelectorAll('#panel-ai-interview .interview-practice-tabs .tab').forEach((tabEl) => {
    const isHistory = /history/i.test(tabEl.textContent || '');
    tabEl.classList.toggle('active', (isHistory ? 'history' : 'start') === interviewPracticeState.activeTab);
  });
}

function switchInterviewPracticeTab(el, tab) {
  applyInterviewPracticeTab(tab);
  if (interviewPracticeState.activeTab === 'history') {
    renderInterviewHistory();
  } else {
    renderInterviewLiveState();
  }
}

function getInterviewStatusBadge(status = 'active') {
  if (status === 'completed') return { className: 'badge-green', label: 'Completed' };
  return { className: 'badge-blue', label: 'In Progress' };
}

function getInterviewProgressText(session) {
  if (!session) return '0 / 0';
  return `${Math.min(Number(session.answeredCount || 0), Number(session.maxQuestions || 0))} / ${Number(session.maxQuestions || 0)}`;
}

function syncInterviewTargetRoleSuggestion() {
  const input = document.getElementById('interviewTargetRole');
  const latestResume = getLatestResumeHistoryEntry();
  if (input && !input.value.trim() && latestResume?.targetRole) {
    input.value = latestResume.targetRole;
  }
}

function renderInterviewSessionMeta(session) {
  const metaEl = document.getElementById('interviewSessionMeta');
  if (!metaEl) return;

  if (!session) {
    metaEl.innerHTML = '';
    return;
  }

  const pills = [
    `<span class="interview-session-pill">Role: ${escapeHtmlText(session.targetRole || '--')}</span>`,
    `<span class="interview-session-pill">Focus: ${escapeHtmlText(session.focus || '--')}</span>`,
    `<span class="interview-session-pill">Duration: ${escapeHtmlText(String(session.durationMinutes || 15))} min</span>`,
    `<span class="interview-session-pill">Progress: ${escapeHtmlText(getInterviewProgressText(session))}</span>`,
  ];

  if (session.specificSkills?.length) {
    pills.push(`<span class="interview-session-pill">Skills: ${escapeHtmlText(session.specificSkills.join(', '))}</span>`);
  }

  metaEl.innerHTML = pills.join('');
}

function renderInterviewTranscript(session) {
  const transcriptEl = document.getElementById('interviewTranscript');
  if (!transcriptEl) return;

  if (!session) {
    transcriptEl.innerHTML = '';
    return;
  }

  const html = [];

  if (session.intro) {
    html.push(`
      <div class="interview-turn assistant">
        <div class="interview-turn-header">
          <span>AI Interviewer</span>
          <span>${escapeHtmlText(formatDateTime(session.createdAt))}</span>
        </div>
        <div class="interview-turn-title">Interview Introduction</div>
        <div class="interview-turn-body">${escapeHtml(session.intro)}</div>
      </div>
    `);
  }

  session.rounds.forEach((round, index) => {
    html.push(`
      <div class="interview-turn assistant">
        <div class="interview-turn-header">
          <span>AI Question</span>
          <span>${escapeHtmlText(formatDateTime(round.askedAt || session.createdAt))}</span>
        </div>
        <div class="interview-turn-title">Question ${index + 1}</div>
        <div class="interview-turn-body">${escapeHtml(round.question || 'No question recorded.')}</div>
      </div>
    `);

    if (round.answer) {
      html.push(`
        <div class="interview-turn user">
          <div class="interview-turn-header">
            <span>Your Answer</span>
            <span>${escapeHtmlText(formatDateTime(round.answeredAt || round.askedAt || session.updatedAt))}</span>
          </div>
          <div class="interview-turn-body">${escapeHtml(round.answer)}</div>
        </div>
      `);
    }

    if (round.feedback) {
      const scoreLabel = round.score === null || round.score === undefined ? 'Coaching' : `Score ${Math.round(round.score)}/100`;
      html.push(`
        <div class="interview-turn feedback">
          <div class="interview-turn-header">
            <span>AI Feedback</span>
            <span>${escapeHtmlText(scoreLabel)}</span>
          </div>
          <div class="interview-turn-body">${escapeHtml(round.feedback)}</div>
        </div>
      `);
    }
  });

  if (session.status === 'completed' && session.summary) {
    html.push(`
      <div class="interview-turn feedback">
        <div class="interview-turn-header">
          <span>Final Summary</span>
          <span>${escapeHtmlText(session.finalScore === null || session.finalScore === undefined ? 'Completed' : `Final Score ${Math.round(session.finalScore)}/100`)}</span>
        </div>
        <div class="interview-turn-body">${escapeHtml(session.summary)}</div>
      </div>
    `);
  }

  transcriptEl.innerHTML = html.join('');
  transcriptEl.scrollTop = transcriptEl.scrollHeight;
}

function renderInterviewSnapshot(session) {
  const viewedSession = session || null;

  setText('interviewSummaryRole', viewedSession?.targetRole || '--');
  setText('interviewSummaryFocus', viewedSession?.focus || '--');
  setText('interviewSummaryProgress', getInterviewProgressText(viewedSession));

  const scoreText = viewedSession
    ? viewedSession.status === 'completed'
      ? `${Math.round(Number(viewedSession.finalScore ?? viewedSession.averageScore ?? 0))}/100`
      : viewedSession.averageScore === null || viewedSession.averageScore === undefined
        ? '--'
        : `${Math.round(Number(viewedSession.averageScore))}/100`
    : '--';
  setText('interviewSummaryScore', scoreText);

  setText(
    'interviewLatestFeedback',
    (viewedSession?.status === 'completed' && viewedSession?.summary)
      ? viewedSession.summary
      : viewedSession?.latestFeedback
      || (viewedSession?.status === 'completed'
        ? 'Interview completed. Review the final summary in the transcript.'
        : 'Answer an interview question to receive AI coaching feedback.'),
  );
}

function renderInterviewLiveState() {
  const session = interviewPracticeState.activeSession;
  const emptyEl = document.getElementById('interviewPracticeEmpty');
  const liveEl = document.getElementById('interviewPracticeLive');
  const badgeEl = document.getElementById('interviewLiveBadge');
  const answerInput = document.getElementById('interviewAnswerInput');
  const answerWrap = answerInput?.closest('.form-group');
  const submitBtn = document.getElementById('submitInterviewAnswerBtn');
  const finishBtn = document.getElementById('finishInterviewBtn');

  if (!session) {
    if (emptyEl) emptyEl.hidden = false;
    if (liveEl) liveEl.hidden = true;
    if (badgeEl) {
      badgeEl.className = 'badge badge-blue';
      badgeEl.textContent = 'Waiting to start';
    }
    renderInterviewSessionMeta(null);
    renderInterviewTranscript(null);
    renderInterviewSnapshot(null);
    return;
  }

  const badge = getInterviewStatusBadge(session.status);
  if (emptyEl) emptyEl.hidden = true;
  if (liveEl) liveEl.hidden = false;
  if (badgeEl) {
    badgeEl.className = `badge ${badge.className}`;
    badgeEl.textContent = badge.label;
  }

  renderInterviewSessionMeta(session);
  renderInterviewTranscript(session);
  renderInterviewSnapshot(session);

  const isCompleted = session.status === 'completed';
  if (answerWrap) answerWrap.hidden = isCompleted;
  if (answerInput) {
    answerInput.disabled = isCompleted;
    answerInput.placeholder = isCompleted
      ? 'This interview session is completed. Start a new session to practice again.'
      : 'Type your interview answer here...';
    if (isCompleted) answerInput.value = '';
  }
  if (submitBtn) {
    submitBtn.hidden = isCompleted;
    submitBtn.disabled = isCompleted;
  }
  if (finishBtn) {
    finishBtn.hidden = isCompleted;
    finishBtn.disabled = isCompleted;
  }
}

function renderInterviewHistory() {
  const listEl = document.getElementById('interviewHistoryList');
  const metaEl = document.getElementById('interviewHistoryMeta');
  if (!listEl || !metaEl) return;

  const history = interviewPracticeState.history || [];
  const activeCount = history.filter((session) => session.status === 'active').length;
  metaEl.textContent = history.length
    ? `${history.length} session${history.length === 1 ? '' : 's'}${activeCount ? ` • ${activeCount} active` : ''}`
    : '0 sessions';

  if (!history.length) {
    listEl.innerHTML = '<div class="interview-empty-state">No interview sessions yet. Start a new interview to build your practice history.</div>';
    return;
  }

  listEl.innerHTML = history.map((session) => {
    const badge = getInterviewStatusBadge(session.status);
    const scoreValue = session.status === 'completed'
      ? Math.round(Number(session.finalScore ?? session.averageScore ?? 0))
      : Math.round(Number(session.averageScore ?? 0));
    const summary = session.summary
      || session.latestFeedback
      || 'Session started. Answer the next question to receive live coaching feedback.';

    return `
      <div class="interview-history-item">
        <div class="interview-history-head">
          <div>
            <div class="interview-history-role">${escapeHtmlText(session.targetRole || 'Interview Practice')}</div>
            <div class="interview-history-meta">
              ${escapeHtmlText(session.focus || 'General Mix')} • ${escapeHtmlText(String(session.durationMinutes || 15))} min • ${escapeHtmlText(formatDateTime(session.updatedAt || session.createdAt))}
            </div>
          </div>
          <div style="text-align:right">
            <div class="interview-history-score">${scoreValue || 0}</div>
            <span class="badge ${badge.className}">${badge.label}</span>
          </div>
        </div>
        <div class="interview-history-summary">${escapeHtml(summary)}</div>
        <div class="interview-history-actions">
          <button class="btn btn-outline btn-sm" type="button" onclick="openInterviewHistorySession('${session._id}')">${session.status === 'active' ? 'Resume Session' : 'Review Session'}</button>
        </div>
      </div>
    `;
  }).join('');
}

function openInterviewHistorySession(sessionId) {
  const session = interviewPracticeState.history.find((item) => String(item._id) === String(sessionId));
  if (!session) {
    showToast('Interview session could not be found.');
    return;
  }

  interviewPracticeState.activeSession = normalizeInterviewSessionState(session);
  renderInterviewLiveState();
  applyInterviewPracticeTab('start');
}

function upsertInterviewSessionHistory(session) {
  const normalized = normalizeInterviewSessionState(session);
  if (!normalized) return null;

  const existingIndex = interviewPracticeState.history.findIndex((item) => String(item._id) === String(normalized._id));
  if (existingIndex >= 0) {
    interviewPracticeState.history[existingIndex] = normalized;
  } else {
    interviewPracticeState.history.unshift(normalized);
  }

  interviewPracticeState.history.sort((a, b) => {
    const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime();
    const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime();
    return bTime - aTime;
  });
  interviewPracticeState.history = interviewPracticeState.history.slice(0, 12);
  return normalized;
}

async function loadInterviewPracticeHistory() {
  try {
    const data = await apiRequest('/api/ai/interview-history');
    const history = Array.isArray(data.history)
      ? data.history.map(normalizeInterviewSessionState).filter(Boolean)
      : [];
    interviewPracticeState.history = history;

    const currentId = interviewPracticeState.activeSession?._id;
    interviewPracticeState.activeSession = currentId
      ? history.find((session) => String(session._id) === String(currentId)) || history.find((session) => session.status === 'active') || null
      : history.find((session) => session.status === 'active') || null;

    syncInterviewTargetRoleSuggestion();
    renderInterviewHistory();
    renderInterviewLiveState();
  } catch (err) {
    renderInterviewHistory();
    renderInterviewLiveState();
    showToast(err.message || 'Unable to load interview practice history');
  }
}

async function startAiInterviewPractice() {
  const targetRole = String(document.getElementById('interviewTargetRole')?.value || '').trim();
  const focus = String(document.getElementById('interviewFocus')?.value || 'General Mix').trim();
  const durationMinutes = Number(document.getElementById('interviewDuration')?.value || 15);
  const specificSkills = String(document.getElementById('interviewSkills')?.value || '').trim();
  const jobDescription = String(document.getElementById('interviewJobDescription')?.value || '').trim();
  const jobUrl = String(document.getElementById('interviewJobUrl')?.value || '').trim();

  if (!targetRole) {
    showToast('Please enter a target role to start interview practice.');
    return;
  }

  const btn = document.getElementById('startInterviewBtn');
  const originalLabel = btn?.innerHTML || 'Start My Interview';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span style="display:inline-block;animation:spin 1s linear infinite">↻</span> Starting...';
  }

  try {
    const data = await apiRequest('/api/ai/interview-start', {
      method: 'POST',
      body: JSON.stringify({
        targetRole,
        focus,
        durationMinutes,
        specificSkills,
        jobDescription,
        jobUrl,
      }),
    });

    const session = upsertInterviewSessionHistory(data.session);
    interviewPracticeState.activeSession = session;
    const answerInput = document.getElementById('interviewAnswerInput');
    if (answerInput) answerInput.value = '';
    renderInterviewHistory();
    renderInterviewLiveState();
    applyInterviewPracticeTab('start');
    showToast('Interview practice started');
  } catch (err) {
    showToast(err.message || 'Unable to start interview practice');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalLabel;
    }
  }
}

async function submitAiInterviewAnswer() {
  const session = interviewPracticeState.activeSession;
  const answerInput = document.getElementById('interviewAnswerInput');
  const answer = String(answerInput?.value || '').trim();

  if (!session?._id) {
    showToast('Start an interview session first.');
    return;
  }
  if (session.status !== 'active') {
    showToast('This interview session is already completed.');
    return;
  }
  if (!answer) {
    showToast('Please type your answer before submitting.');
    return;
  }

  const submitBtn = document.getElementById('submitInterviewAnswerBtn');
  const finishBtn = document.getElementById('finishInterviewBtn');
  const originalSubmitLabel = submitBtn?.innerHTML || 'Submit Answer';
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span style="display:inline-block;animation:spin 1s linear infinite">↻</span> Evaluating...';
  }
  if (finishBtn) finishBtn.disabled = true;

  try {
    const data = await apiRequest('/api/ai/interview-answer', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: session._id,
        answer,
      }),
    });

    const updatedSession = upsertInterviewSessionHistory(data.session);
    interviewPracticeState.activeSession = updatedSession;
    if (answerInput) answerInput.value = '';
    renderInterviewHistory();
    renderInterviewLiveState();
    if (updatedSession?.status === 'completed') {
      await loadNotifications();
      showToast('Interview completed. Review your final feedback.');
    } else {
      showToast('Answer submitted. Next question is ready.');
    }
  } catch (err) {
    showToast(err.message || 'Unable to submit interview answer');
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalSubmitLabel;
    }
    if (finishBtn) finishBtn.disabled = false;
  }
}

async function finishAiInterviewPractice() {
  const session = interviewPracticeState.activeSession;
  if (!session?._id) {
    showToast('Start an interview session first.');
    return;
  }
  if (session.status === 'completed') {
    showToast('This interview session is already completed.');
    return;
  }

  const finishBtn = document.getElementById('finishInterviewBtn');
  const submitBtn = document.getElementById('submitInterviewAnswerBtn');
  const originalFinishLabel = finishBtn?.innerHTML || 'Finish Interview';
  if (finishBtn) {
    finishBtn.disabled = true;
    finishBtn.innerHTML = '<span style="display:inline-block;animation:spin 1s linear infinite">↻</span> Finishing...';
  }
  if (submitBtn) submitBtn.disabled = true;

  try {
    const data = await apiRequest('/api/ai/interview-finish', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: session._id,
      }),
    });

    const finishedSession = upsertInterviewSessionHistory(data.session);
    interviewPracticeState.activeSession = finishedSession;
    renderInterviewHistory();
    renderInterviewLiveState();
    await loadNotifications();
    showToast('Interview practice finished');
  } catch (err) {
    showToast(err.message || 'Unable to finish interview practice');
  } finally {
    if (finishBtn) {
      finishBtn.disabled = false;
      finishBtn.innerHTML = originalFinishLabel;
    }
    if (submitBtn) submitBtn.disabled = false;
  }
}

// ── AI CHAT ──
let aiIsTyping = false;
let conversationHistory = [];
const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;
const voiceReplySupported = 'speechSynthesis' in window;
let speechRecognition = null;
let voiceInputActive = false;
let voiceInputHadError = false;
let voiceTranscriptBuffer = '';
let voiceReplyEnabled = true;
let voiceReplySpeaking = false;
let voiceReplyRequestId = 0;

function resizeAiInputField(input = document.getElementById('aiInput')) {
  if (!input) return;
  input.style.height = 'auto';
  input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
}

function setAiVoiceStatus(message, tone = '') {
  const status = document.getElementById('aiVoiceStatus');
  if (!status) return;
  status.textContent = message || 'Voice assistant ready.';
  status.className = `ai-voice-status${tone ? ` ${tone}` : ''}`;
}

function getSelectedVoiceLanguage() {
  return document.getElementById('aiVoiceLang')?.value || 'hi-IN';
}

function updateVoiceControls() {
  const micBtn = document.getElementById('aiMicBtn');
  const replyBtn = document.getElementById('aiVoiceReplyBtn');
  const stopBtn = document.getElementById('aiStopVoiceBtn');
  const currentLang = getSelectedVoiceLanguage();

  if (micBtn) {
    micBtn.disabled = !SpeechRecognitionCtor || aiIsTyping;
    micBtn.classList.toggle('listening', voiceInputActive);
    micBtn.textContent = voiceInputActive ? '🎙' : '🎙';
    micBtn.title = SpeechRecognitionCtor
      ? `Start voice input (${currentLang === 'hi-IN' ? 'Hindi / Hinglish' : 'English'})`
      : 'Voice input is not supported in this browser';
  }

  if (replyBtn) {
    replyBtn.disabled = !voiceReplySupported;
    replyBtn.classList.toggle('active', voiceReplyEnabled && voiceReplySupported);
    replyBtn.textContent = '🔊';
    replyBtn.title = !voiceReplySupported
      ? 'Voice reply is not supported in this browser'
      : (voiceReplyEnabled ? 'Voice reply is on' : 'Voice reply is off');
  }

  if (stopBtn) {
    stopBtn.hidden = !voiceReplySpeaking;
    stopBtn.disabled = !voiceReplySpeaking;
    stopBtn.textContent = '⏹';
  }
}

function normalizeSpeechText(text) {
  return String(text || '')
    .replace(/<br\s*\/?>/gi, '. ')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/[`#>*_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function chooseSpeechVoice() {
  if (!voiceReplySupported) return null;
  const voices = window.speechSynthesis.getVoices();
  const selectedLang = getSelectedVoiceLanguage();
  return voices.find((voice) => voice.lang === selectedLang)
    || voices.find((voice) => selectedLang === 'hi-IN' && /hi[-_]/i.test(voice.lang))
    || voices.find((voice) => selectedLang === 'en-IN' && /en[-_]IN/i.test(voice.lang))
    || voices.find((voice) => /^en[-_]/i.test(voice.lang))
    || voices[0]
    || null;
}

function chunkSpeechText(text, maxLength = 220) {
  const normalized = normalizeSpeechText(text);
  if (!normalized) return [];

  const chunks = [];
  const sentences = normalized.split(/(?<=[.!?])\s+/);
  let current = '';

  const pushChunk = (value) => {
    const clean = String(value || '').trim();
    if (clean) chunks.push(clean);
  };

  sentences.forEach((sentence) => {
    const cleanSentence = sentence.trim();
    if (!cleanSentence) return;

    if (cleanSentence.length > maxLength) {
      const words = cleanSentence.split(/\s+/);
      let partial = current;

      words.forEach((word) => {
        const candidate = `${partial} ${word}`.trim();
        if (candidate.length > maxLength && partial) {
          pushChunk(partial);
          partial = word;
        } else {
          partial = candidate;
        }
      });

      current = partial;
      return;
    }

    const candidate = `${current} ${cleanSentence}`.trim();
    if (candidate.length > maxLength && current) {
      pushChunk(current);
      current = cleanSentence;
    } else {
      current = candidate;
    }
  });

  pushChunk(current);
  return chunks;
}

function stopVoiceReply() {
  if (!voiceReplySupported) return;
  voiceReplyRequestId += 1;
  window.speechSynthesis.cancel();
  voiceReplySpeaking = false;
  updateVoiceControls();
  if (!voiceInputActive) setAiVoiceStatus(voiceReplyEnabled ? 'Voice assistant ready.' : 'Voice reply is turned off.');
}

function speakVoiceReply(text) {
  if (!voiceReplyEnabled || !voiceReplySupported) return;

  const speechChunks = chunkSpeechText(text);
  if (!speechChunks.length) return;

  stopVoiceReply();
  const requestId = Date.now();
  voiceReplyRequestId = requestId;
  const voice = chooseSpeechVoice();
  const speechLang = voice?.lang || getSelectedVoiceLanguage() || 'en-IN';
  voiceReplySpeaking = true;
  setAiVoiceStatus('Speaking AI reply...', 'success');
  updateVoiceControls();

  const speakChunkAt = (index) => {
    if (requestId !== voiceReplyRequestId) return;

    if (index >= speechChunks.length) {
      voiceReplySpeaking = false;
      updateVoiceControls();
      if (!voiceInputActive) setAiVoiceStatus('Voice assistant ready.');
      return;
    }

    const utterance = new SpeechSynthesisUtterance(speechChunks[index]);
    if (voice) utterance.voice = voice;
    utterance.lang = speechLang;
    utterance.rate = 1;
    utterance.pitch = 1;

    utterance.onend = () => {
      if (requestId !== voiceReplyRequestId) return;
      setTimeout(() => {
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
        speakChunkAt(index + 1);
      }, 40);
    };

    utterance.onerror = () => {
      if (requestId !== voiceReplyRequestId) return;
      voiceReplySpeaking = false;
      updateVoiceControls();
      setAiVoiceStatus('Voice reply could not be played.', 'error');
    };

    if (window.speechSynthesis.paused) window.speechSynthesis.resume();
    window.speechSynthesis.speak(utterance);
  };

  setTimeout(() => {
    if (requestId !== voiceReplyRequestId) return;
    if (window.speechSynthesis.paused) window.speechSynthesis.resume();
    speakChunkAt(0);
  }, 60);
}

function getSpeechRecognition() {
  if (!SpeechRecognitionCtor) return null;
  if (speechRecognition) return speechRecognition;

  speechRecognition = new SpeechRecognitionCtor();
  speechRecognition.lang = getSelectedVoiceLanguage();
  speechRecognition.interimResults = true;
  speechRecognition.continuous = true;
  speechRecognition.maxAlternatives = 3;

  speechRecognition.onstart = () => {
    voiceInputActive = true;
    voiceInputHadError = false;
    voiceTranscriptBuffer = '';
    stopVoiceReply();
    updateVoiceControls();
    setAiVoiceStatus('Listening... speak now.', 'listening');
  };

  speechRecognition.onresult = (event) => {
    let finalTranscript = '';
    let interimTranscript = '';

    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const transcript = event.results[i]?.[0]?.transcript || '';
      if (event.results[i].isFinal) finalTranscript += ` ${transcript}`;
      else interimTranscript += ` ${transcript}`;
    }

    if (finalTranscript.trim()) {
      voiceTranscriptBuffer = `${voiceTranscriptBuffer} ${finalTranscript}`.trim();
    }

    const visibleTranscript = `${voiceTranscriptBuffer} ${interimTranscript}`.trim();
    const input = document.getElementById('aiInput');
    if (input && visibleTranscript) {
      input.value = visibleTranscript;
      resizeAiInputField(input);
    }

    setAiVoiceStatus(visibleTranscript ? 'Listening... transcript captured.' : 'Listening... speak now.', 'listening');
  };

  speechRecognition.onerror = (event) => {
    voiceInputHadError = true;
    const errorMap = {
      'not-allowed': 'Microphone permission was denied.',
      'service-not-allowed': 'Microphone permission was denied.',
      'audio-capture': 'No microphone was detected.',
      'no-speech': 'No speech was detected. Click the mic, wait for listening, then speak closer to the mic.',
      network: 'Voice input hit a network issue. Try again.',
      aborted: 'Voice input was stopped.',
    };
    setAiVoiceStatus(errorMap[event.error] || 'Voice input could not start.', 'error');
  };

  speechRecognition.onend = () => {
    const input = document.getElementById('aiInput');
    const finalMessage = String(input?.value || voiceTranscriptBuffer || '').trim();

    voiceInputActive = false;
    updateVoiceControls();

    if (!voiceInputHadError && finalMessage) {
      setAiVoiceStatus('Voice message captured. Sending...', 'success');
      sendAiMessage(finalMessage);
      return;
    }

    if (!voiceInputHadError) {
      setAiVoiceStatus('Voice input stopped.');
    }
  };

  return speechRecognition;
}

function handleVoiceLanguageChange() {
  const selectedLang = getSelectedVoiceLanguage();
  if (speechRecognition) speechRecognition.lang = selectedLang;
  const label = selectedLang === 'hi-IN' ? 'Hindi / Hinglish' : 'English';
  setAiVoiceStatus(`Voice language set to ${label}.`, 'success');
  updateVoiceControls();
}

function toggleVoiceInput() {
  if (!SpeechRecognitionCtor) {
    setAiVoiceStatus('Voice input works in supported browsers like Edge or Chrome.', 'error');
    showToast('Voice input is not supported in this browser');
    updateVoiceControls();
    return;
  }

  const recognition = getSpeechRecognition();
  if (!recognition) return;

  if (voiceInputActive) {
    recognition.stop();
    return;
  }

  try {
    recognition.lang = getSelectedVoiceLanguage();
    recognition.start();
  } catch (_) {
    setAiVoiceStatus('Voice input is already starting. Please wait a moment.', 'error');
  }
}

function toggleVoiceReply() {
  if (!voiceReplySupported) {
    setAiVoiceStatus('Voice reply is not supported in this browser.', 'error');
    showToast('Voice reply is not supported in this browser');
    updateVoiceControls();
    return;
  }

  voiceReplyEnabled = !voiceReplyEnabled;
  if (!voiceReplyEnabled) {
    stopVoiceReply();
    setAiVoiceStatus('Voice reply is turned off.');
  } else {
    setAiVoiceStatus('Voice reply is turned on.', 'success');
  }
  updateVoiceControls();
}

function addMessage(text, isUser = false) {
  const container = document.getElementById('aiMessages');
  const div = document.createElement('div');
  div.className = `ai-msg ${isUser ? 'user' : 'ai'}`;
  if (isUser) {
    div.innerHTML = `<div class="ai-avatar" style="background:linear-gradient(135deg,var(--accent),var(--accent2))">${getInitials(getDisplayName(authSession.user || {}))}</div><div class="ai-bubble">${escapeHtml(text)}</div>`;
  } else {
    div.innerHTML = `<div class="ai-avatar">🤖</div><div class="ai-bubble">${escapeHtml(text)}</div>`;
  }
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
  return div;
}

function addTypingIndicator() {
  const container = document.getElementById('aiMessages');
  const div = document.createElement('div');
  div.className = 'ai-msg ai';
  div.id = 'typing-indicator';
  div.innerHTML = `<div class="ai-avatar">🤖</div><div class="ai-bubble"><div class="ai-typing"><span></span><span></span><span></span></div></div>`;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function removeTypingIndicator() {
  document.getElementById('typing-indicator')?.remove();
}

function escapeHtml(text) {
  return String(text || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>');
}

async function sendAiMessage(prefilledMessage = '') {
  if (aiIsTyping) return;
  const input = document.getElementById('aiInput');
  const msg = String(prefilledMessage || input.value || '').trim();
  if (!msg) return;
  input.value = '';
  resizeAiInputField(input);
  stopVoiceReply();

  conversationHistory.push({ role: 'user', content: msg });
  addMessage(msg, true);
  aiIsTyping = true;
  document.getElementById('aiSendBtn').disabled = true;
  updateVoiceControls();
  addTypingIndicator();

  try {
    const userRole = getStoredSessionUser()?.role || authSession.user?.role || 'student';
    const data = await apiRequest('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({
        message: msg,
        history: conversationHistory,
        userRole,
      }),
    });
    removeTypingIndicator();
    const reply = data.reply || 'Sorry, I could not generate a response.';
    conversationHistory.push({ role: 'assistant', content: reply });
    addMessage(reply);
    speakVoiceReply(reply);
  } catch (err) {
    removeTypingIndicator();
    addMessage(`Error: ${err.message || 'Unable to reach the AI service right now.'}`);
    setAiVoiceStatus('AI reply failed. Please try again.', 'error');
  } finally {
    aiIsTyping = false;
    document.getElementById('aiSendBtn').disabled = false;
    updateVoiceControls();
  }
}

function sendQuickMsg(msg) {
  sendAiMessage(msg);
}

function aiEnterSend(e) {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendAiMessage(); }
}

// Auto-resize textarea
document.addEventListener('DOMContentLoaded', () => {
  const ai = document.getElementById('aiInput');
  if (ai) ai.addEventListener('input', function() {
    resizeAiInputField(this);
  });

  if (voiceReplySupported && window.speechSynthesis?.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = () => updateVoiceControls();
  }

  updateVoiceControls();
  if (!SpeechRecognitionCtor && !voiceReplySupported) {
    setAiVoiceStatus('Voice input and reply are not supported in this browser.', 'error');
  } else if (!SpeechRecognitionCtor) {
    setAiVoiceStatus('Voice reply is ready. Voice input works best in supported browsers like Edge or Chrome.');
  } else if (!voiceReplySupported) {
    setAiVoiceStatus('Voice input is ready. Voice reply is not supported in this browser.', 'error');
  } else {
    setAiVoiceStatus('Voice assistant ready.');
  }

  ['analyzer', 'compare', 'jobdesc'].forEach((target) => {
    const config = getResumeUploadConfig(target);
    const textarea = document.getElementById(config.textareaId);
    if (textarea) textarea.addEventListener('input', () => syncUploadClearButton(target));
    setUploadedContentState(target, false);
    syncUploadClearButton(target);
  });

  syncInterviewTargetRoleSuggestion();
  applyInterviewPracticeTab(interviewPracticeState.activeTab);
  renderCareerGuidanceHistory();
  renderInterviewHistory();
  renderInterviewLiveState();

  const initialBubble = document.querySelector('#aiMessages .ai-msg.ai .ai-bubble');
  if (initialBubble) {
    conversationHistory = [{
      role: 'assistant',
      content: initialBubble.textContent.replace(/\s+/g, ' ').trim(),
    }];
  }
});

// ── CHARTS ──
function setChartEmptyState(canvasId, emptyId, isEmpty) {
  const canvas = document.getElementById(canvasId);
  const empty = document.getElementById(emptyId);
  if (canvas) canvas.style.display = isEmpty ? 'none' : 'block';
  if (empty) empty.style.display = isEmpty ? 'flex' : 'none';
}

function destroyDashChart(key) {
  if (dashCharts[key]) {
    dashCharts[key].destroy();
    dashCharts[key] = null;
  }
}

function destroyExtraChart(key) {
  if (extraCharts[key]) {
    extraCharts[key].destroy();
    extraCharts[key] = null;
  }
}

function updateDashboardSummaryStats(history, latest) {
  const totalAnalyses = history.length;
  const averageScore = totalAnalyses
    ? Math.round(history.reduce((sum, entry) => sum + Number(entry.overallScore || 0), 0) / totalAnalyses)
    : 0;
  const bestScore = totalAnalyses
    ? Math.max(...history.map((entry) => Number(entry.overallScore || 0)))
    : 0;

  setText('dashAnalysisCount', totalAnalyses ? String(totalAnalyses) : '--');
  setText('dashAnalysisCountMeta', totalAnalyses ? 'Last 10 records' : 'No analysis history yet');
  setText('dashAverageScore', totalAnalyses ? `${averageScore}%` : '--');
  setText('dashAverageScoreMeta', totalAnalyses ? 'Rolling average' : 'Waiting for first analysis');
  setText('dashBestScore', totalAnalyses ? `${bestScore}%` : '--');
  setText('dashBestScoreMeta', latest ? `Latest on ${formatShortDate(latest.timestamp)}` : 'Best of recent history');
}

function renderStatusMixChart(latest) {
  const legendMap = [
    ['statusLegendKeywords', latest ? `${latest.keywordScore}%` : '--'],
    ['statusLegendFormat', latest ? `${latest.formatScore}%` : '--'],
    ['statusLegendExperience', latest ? `${latest.experienceScore}%` : '--'],
    ['statusLegendSkills', latest ? `${latest.skillsScore}%` : '--'],
  ];
  legendMap.forEach(([id, value]) => setText(id, value));

  if (!latest) {
    destroyDashChart('status');
    setChartEmptyState('statusChart', 'statusChartEmpty', true);
    return;
  }

  setChartEmptyState('statusChart', 'statusChartEmpty', false);
  destroyDashChart('status');
  dashCharts.status = new Chart(document.getElementById('statusChart'), {
    type: 'doughnut',
    data: {
      labels: ['Keywords', 'Format', 'Experience', 'Skills'],
      datasets: [{
        data: [latest.keywordScore, latest.formatScore, latest.experienceScore, latest.skillsScore],
        backgroundColor: ['#3b82f6', '#f59e0b', '#10b981', '#ef4444'],
        borderWidth: 0,
        hoverOffset: 4,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      cutout: '70%',
    },
  });
}

function renderLatestScoreBreakdownChart(latest) {
  const summaryEl = document.getElementById('matchChartSummary');
  if (!latest) {
    destroyDashChart('match');
    setChartEmptyState('matchChart', 'matchChartEmpty', true);
    if (summaryEl) summaryEl.textContent = 'Run Resume Analyzer to view the latest five-score snapshot.';
    return;
  }

  setChartEmptyState('matchChart', 'matchChartEmpty', false);
  if (summaryEl) summaryEl.textContent = `Overall ${latest.overallScore}% • Keywords ${latest.keywordScore}% • Format ${latest.formatScore}% • Experience ${latest.experienceScore}% • Skills ${latest.skillsScore}%`;
  destroyDashChart('match');
  dashCharts.match = new Chart(document.getElementById('matchChart'), {
    type: 'bar',
    data: {
      labels: ['Overall', 'Keywords', 'Format', 'Experience', 'Skills'],
      datasets: [{
        data: [latest.overallScore, latest.keywordScore, latest.formatScore, latest.experienceScore, latest.skillsScore],
        backgroundColor: ['#06b6d4', '#3b82f6', '#8b5cf6', '#10b981', '#f59e0b'],
        borderRadius: 6,
        borderSkipped: false,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          grid: { color: '#1e2f50' },
          ticks: { color: '#64748b', font: { size: 10 } },
        },
        x: {
          grid: { display: false },
          ticks: { color: '#64748b', font: { size: 10 } },
        },
      },
    },
  });
}

function renderScoreHistoryDashboardChart(history) {
  if (!history.length) {
    destroyDashChart('activity');
    setChartEmptyState('activityChart', 'activityChartEmpty', true);
    return;
  }

  setChartEmptyState('activityChart', 'activityChartEmpty', false);
  destroyDashChart('activity');
  dashCharts.activity = new Chart(document.getElementById('activityChart'), {
    type: 'line',
    data: {
      labels: history.map((entry) => formatShortDate(entry.timestamp)),
      datasets: [{
        label: 'Overall Score',
        data: history.map((entry) => Number(entry.overallScore || 0)),
        borderColor: '#06b6d4',
        backgroundColor: 'rgba(6,182,212,0.12)',
        tension: 0.35,
        fill: true,
        pointRadius: 4,
        pointBackgroundColor: '#3b82f6',
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: { color: '#94a3b8', font: { size: 11 } },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          max: 100,
          grid: { color: '#1e2f50' },
          ticks: { color: '#64748b', font: { size: 10 } },
        },
        x: {
          grid: { display: false },
          ticks: { color: '#64748b', font: { size: 10 } },
        },
      },
    },
  });
}

function initDashCharts() {
  const history = getResumeHistory();
  const latest = getLatestResumeHistoryEntry();
  updateDashboardSummaryStats(history, latest);
  renderStatusMixChart(latest);
  renderLatestScoreBreakdownChart(latest);
  renderScoreHistoryDashboardChart(history);
}

function initRankCharts() {
  destroyExtraChart('rank');
  destroyExtraChart('dist');

  const labels = topCandidatesState.map((candidate) => candidate.name.split(' ')[0]);
  const scores = topCandidatesState.map((candidate) => Number(candidate.overallScore || 0));
  const counts = topCandidatesState.map((candidate) => Number(candidate.analysesRun || 0));

  extraCharts.rank = new Chart(document.getElementById('rankChart'), {
    type: 'bar',
    data: {
      labels: labels.length ? labels : ['No Data'],
      datasets: [{
        label: 'ATS Score %',
        data: scores.length ? scores : [0],
        backgroundColor: ['#10b981', '#06b6d4', '#8b5cf6', '#f59e0b', '#ef4444'],
        borderRadius: 8,
        borderSkipped: false,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: 'y',
      plugins: { legend: { display: false } },
      scales: {
        x: {
          beginAtZero: true,
          max: 100,
          grid: { color: '#1e2f50' },
          ticks: { color: '#64748b', font: { size: 10 } },
        },
        y: {
          grid: { display: false },
          ticks: { color: '#94a3b8', font: { size: 12 } },
        },
      },
    },
  });

  extraCharts.dist = new Chart(document.getElementById('distChart'), {
    type: 'scatter',
    data: {
      datasets: [{
        label: 'Candidates',
        data: topCandidatesState.length
          ? topCandidatesState.map((candidate) => ({ x: Number(candidate.overallScore || 0), y: Number(candidate.analysesRun || 0) }))
          : [{ x: 0, y: 0 }],
        backgroundColor: '#06b6d4',
        pointRadius: 8,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: {
          min: 0,
          max: 100,
          grid: { color: '#1e2f50' },
          ticks: { color: '#64748b', font: { size: 10 } },
          title: { display: true, text: 'ATS Score', color: '#64748b' },
        },
        y: {
          min: 0,
          suggestedMax: Math.max(5, ...counts, 0),
          grid: { color: '#1e2f50' },
          ticks: { color: '#64748b', font: { size: 10 }, precision: 0 },
          title: { display: true, text: 'Analyses Run', color: '#64748b' },
        },
      },
    },
  });
}

function initAdminCharts() {
  destroyExtraChart('growth');

  const growth = Array.isArray(adminOverviewState?.growth) ? adminOverviewState.growth : [];
  extraCharts.growth = new Chart(document.getElementById('growthChart'), {
    type: 'line',
    data: {
      labels: growth.length ? growth.map((item) => item.label) : ['No Data'],
      datasets: [
        { label: 'Students', data: growth.length ? growth.map((item) => item.students) : [0], borderColor: '#3b82f6', tension: .4, pointRadius: 3, pointBackgroundColor: '#3b82f6', fill: false },
        { label: 'Companies', data: growth.length ? growth.map((item) => item.companies) : [0], borderColor: '#10b981', tension: .4, pointRadius: 3, pointBackgroundColor: '#10b981', fill: false },
      ],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { labels: { color: '#94a3b8', font: { size: 11 } } } }, scales: { y: { grid: { color: '#1e2f50' }, ticks: { color: '#64748b', font: { size: 10 } } }, x: { grid: { display: false }, ticks: { color: '#64748b', font: { size: 10 } } } } }
  });
}

// ── ESCAPE KEY ──
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeChangePasswordModal();
    closeProfileModal();
    closeProfileDropdown();
  }
});
