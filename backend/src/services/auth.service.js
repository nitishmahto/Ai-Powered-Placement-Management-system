const mongoose = require('mongoose');
const crypto = require('crypto');
const User = require('../models/User.model');
const { hashPassword, comparePassword } = require('../utils/hash');
const { signToken } = require('../utils/jwt');
const otpService = require('./otp.service');

const memoryUsers = new Map();
const isDbReady = () => mongoose.connection.readyState === 1;

const cloneUser = (user) => {
  const obj = typeof user.toObject === 'function' ? user.toObject() : { ...user };
  delete obj.passwordHash;
  return obj;
};

const normalizeUsername = (username) => String(username || '').trim().toLowerCase();
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

const findMemoryUser = (predicate) => {
  for (const user of memoryUsers.values()) {
    if (predicate(user)) return user;
  }
  return null;
};

const createNotification = ({ message, type = 'info' }) => ({
  _id: new mongoose.Types.ObjectId().toHexString(),
  message: String(message || '').trim(),
  type,
  isRead: false,
  createdAt: new Date(),
});

const sortNotificationsNewestFirst = (notifications = []) => (
  [...notifications].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
);

const normalizeRegisterPayload = (payload) => {
  const role = payload.role || 'student';
  const phone = otpService.normalizeDestination('mobile', payload.phone);
  const hrContactName = payload.hrContactName || payload.name;

  return {
    username: normalizeUsername(payload.username),
    name: payload.name || (role === 'company' ? hrContactName || payload.companyName : payload.name),
    email: normalizeEmail(payload.email),
    password: payload.password,
    phone,
    emailOtp: payload.emailOtp,
    mobileOtp: payload.mobileOtp,
    university: payload.university,
    degree: payload.degree,
    role,
    graduationYear: payload.graduationYear,
    linkedinUrl: payload.linkedinUrl,
    githubUrl: payload.githubUrl,
    bio: payload.bio,
    companyName: payload.companyName,
    industry: payload.industry,
    hrContactName,
    emailVerified: true,
    mobileVerified: true,
  };
};

const findExistingUser = async ({ email, username, phone, excludeId } = {}) => {
  const matches = [];
  if (email) matches.push({ email });
  if (username) matches.push({ username });
  if (phone) matches.push({ phone });
  if (!matches.length) return null;

  if (isDbReady()) {
    const user = await User.findOne(matches.length === 1 ? matches[0] : { $or: matches });
    if (!user) return null;
    if (excludeId && String(user._id) === String(excludeId)) return null;
    return user;
  }

  return findMemoryUser((user) => {
    if (excludeId && String(user._id) === String(excludeId)) return false;
    return (email && user.email === email) || (username && user.username === username) || (phone && user.phone === phone);
  });
};

const register = async (payload) => {
  const userData = normalizeRegisterPayload(payload);
  const existing = await findExistingUser({
    email: userData.email,
    username: userData.username,
    phone: userData.phone,
  });

  if (existing) {
    if (existing.email === userData.email) throw Object.assign(new Error('Email already in use'), { status: 409 });
    if (existing.username === userData.username) throw Object.assign(new Error('Username already in use'), { status: 409 });
    if (existing.phone === userData.phone) throw Object.assign(new Error('Mobile number already in use'), { status: 409 });
  }

  otpService.consumeOtp({ type: 'email', value: userData.email, code: userData.emailOtp });
  otpService.consumeOtp({ type: 'mobile', value: userData.phone, code: userData.mobileOtp });

  const passwordHash = await hashPassword(userData.password);

  if (isDbReady()) {
    const user = await User.create({
      username: userData.username,
      name: userData.name,
      email: userData.email,
      passwordHash,
      phone: userData.phone,
      role: userData.role,
      emailVerified: true,
      mobileVerified: true,
      university: userData.university,
      degree: userData.degree,
      graduationYear: userData.graduationYear,
      linkedinUrl: userData.linkedinUrl,
      githubUrl: userData.githubUrl,
      bio: userData.bio,
      companyName: userData.companyName,
      industry: userData.industry,
      hrContactName: userData.hrContactName,
      notifications: [],
    });
    const token = signToken({ id: user._id, email: user.email, role: user.role });
    return { user: cloneUser(user), token };
  }

  const id = crypto.randomUUID();
  const user = {
    _id: id,
    username: userData.username,
    name: userData.name,
    email: userData.email,
    passwordHash,
    phone: userData.phone,
    role: userData.role,
    emailVerified: true,
    mobileVerified: true,
    university: userData.university,
    degree: userData.degree,
    graduationYear: userData.graduationYear,
    linkedinUrl: userData.linkedinUrl,
    githubUrl: userData.githubUrl,
    bio: userData.bio,
    companyName: userData.companyName,
    industry: userData.industry,
    hrContactName: userData.hrContactName,
    notifications: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  memoryUsers.set(id, user);
  const token = signToken({ id, email: user.email, role: user.role });
  return { user: cloneUser(user), token };
};

const assertRoleMatches = (user, role) => {
  if (role && user.role !== role) {
    throw Object.assign(new Error(`This account belongs to the ${user.role} portal`), { status: 403 });
  }
};

const login = async ({ identifier, password, role }) => {
  const raw = String(identifier || '').trim();
  const isEmail = raw.includes('@');
  const normalizedIdentifier = isEmail ? normalizeEmail(raw) : normalizeUsername(raw);

  if (isDbReady()) {
    const user = await User.findOne(isEmail ? { email: normalizedIdentifier } : { username: normalizedIdentifier });
    if (!user || !(await comparePassword(password, user.passwordHash)))
      throw Object.assign(new Error('Invalid username/email or password'), { status: 401 });
    assertRoleMatches(user, role);
    const token = signToken({ id: user._id, email: user.email, role: user.role });
    return { user: cloneUser(user), token };
  }

  const user = findMemoryUser((entry) => (
    (isEmail ? entry.email === normalizedIdentifier : entry.username === normalizedIdentifier)
  ));
  if (!user || !(await comparePassword(password, user.passwordHash)))
    throw Object.assign(new Error('Invalid username/email or password'), { status: 401 });
  assertRoleMatches(user, role);
  const token = signToken({ id: user._id, email: user.email, role: user.role });
  return { user: cloneUser(user), token };
};

const sendOtp = (payload) => otpService.sendOtp(payload);

const verifyOtp = (payload) => otpService.verifyOtp(payload);

const getMe = async (userId) => {
  if (isDbReady()) {
    const user = await User.findById(userId);
    if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
    return cloneUser(user);
  }
  const user = memoryUsers.get(String(userId));
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
  return cloneUser(user);
};

const updateMe = async (userId, updates) => {
  const forbiddenFields = ['email', 'role', 'passwordHash'];
  const allowedFields = ['name', 'username', 'phone', 'university', 'degree', 'graduationYear', 'linkedinUrl', 'githubUrl', 'avatar', 'bio', 'companyName', 'industry', 'hrContactName'];

  const forbidden = forbiddenFields.find((field) => Object.prototype.hasOwnProperty.call(updates, field));
  if (forbidden) {
    throw Object.assign(new Error(`${forbidden} cannot be updated from this route`), { status: 400 });
  }

  const normalizedUpdates = {};
  allowedFields.forEach((field) => {
    if (Object.prototype.hasOwnProperty.call(updates, field)) {
      normalizedUpdates[field] = updates[field];
    }
  });

  if (!Object.keys(normalizedUpdates).length) {
    throw Object.assign(new Error('No valid profile fields provided'), { status: 400 });
  }

  if (normalizedUpdates.name !== undefined) normalizedUpdates.name = String(normalizedUpdates.name || '').trim();
  if (normalizedUpdates.username !== undefined) normalizedUpdates.username = normalizeUsername(normalizedUpdates.username);
  if (normalizedUpdates.phone !== undefined) normalizedUpdates.phone = normalizedUpdates.phone ? otpService.normalizeDestination('mobile', normalizedUpdates.phone) : '';
  if (normalizedUpdates.university !== undefined) normalizedUpdates.university = String(normalizedUpdates.university || '').trim();
  if (normalizedUpdates.degree !== undefined) normalizedUpdates.degree = String(normalizedUpdates.degree || '').trim();
  if (normalizedUpdates.graduationYear !== undefined) normalizedUpdates.graduationYear = String(normalizedUpdates.graduationYear || '').trim();
  if (normalizedUpdates.linkedinUrl !== undefined) normalizedUpdates.linkedinUrl = String(normalizedUpdates.linkedinUrl || '').trim();
  if (normalizedUpdates.githubUrl !== undefined) normalizedUpdates.githubUrl = String(normalizedUpdates.githubUrl || '').trim();
  if (normalizedUpdates.avatar !== undefined) normalizedUpdates.avatar = String(normalizedUpdates.avatar || '').trim();
  if (normalizedUpdates.bio !== undefined) normalizedUpdates.bio = String(normalizedUpdates.bio || '').trim();
  if (normalizedUpdates.companyName !== undefined) normalizedUpdates.companyName = String(normalizedUpdates.companyName || '').trim();
  if (normalizedUpdates.industry !== undefined) normalizedUpdates.industry = String(normalizedUpdates.industry || '').trim();
  if (normalizedUpdates.hrContactName !== undefined) {
    normalizedUpdates.hrContactName = String(normalizedUpdates.hrContactName || '').trim();
    normalizedUpdates.name = normalizedUpdates.hrContactName;
  }

  const existing = await findExistingUser({
    username: normalizedUpdates.username,
    phone: normalizedUpdates.phone,
    excludeId: userId,
  });

  if (existing) {
    if (normalizedUpdates.username && existing.username === normalizedUpdates.username)
      throw Object.assign(new Error('Username already in use'), { status: 409 });
    if (normalizedUpdates.phone && existing.phone === normalizedUpdates.phone)
      throw Object.assign(new Error('Mobile number already in use'), { status: 409 });
  }

  if (isDbReady()) {
    const user = await User.findByIdAndUpdate(userId, {
      $set: normalizedUpdates,
      $push: {
        notifications: createNotification({
          message: 'Your profile was updated successfully.',
          type: 'success',
        }),
      },
    }, { new: true, runValidators: true });
    if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
    return cloneUser(user);
  }

  const user = memoryUsers.get(String(userId));
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
  const notifications = Array.isArray(user.notifications) ? user.notifications : [];
  notifications.push(createNotification({
    message: 'Your profile was updated successfully.',
    type: 'success',
  }));
  Object.assign(user, normalizedUpdates, { notifications, updatedAt: new Date() });
  memoryUsers.set(String(userId), user);
  return cloneUser(user);
};

const changePassword = async (userId, { currentPassword, newPassword }) => {
  const normalizedCurrentPassword = String(currentPassword || '');
  const normalizedNewPassword = String(newPassword || '');

  if (!normalizedCurrentPassword || !normalizedNewPassword) {
    throw Object.assign(new Error('Current password and new password are required'), { status: 400 });
  }

  if (normalizedCurrentPassword === normalizedNewPassword) {
    throw Object.assign(new Error('New password must be different from old password'), { status: 400 });
  }

  if (isDbReady()) {
    const user = await User.findById(userId);
    if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

    const isMatch = await comparePassword(normalizedCurrentPassword, user.passwordHash);
    if (!isMatch) {
      throw Object.assign(new Error('Old password is incorrect'), { status: 401 });
    }

    user.passwordHash = await hashPassword(normalizedNewPassword);
    user.notifications.push(createNotification({
      message: 'Your password was changed successfully.',
      type: 'success',
    }));
    await user.save();
    return cloneUser(user);
  }

  const user = memoryUsers.get(String(userId));
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });

  const isMatch = await comparePassword(normalizedCurrentPassword, user.passwordHash);
  if (!isMatch) {
    throw Object.assign(new Error('Old password is incorrect'), { status: 401 });
  }

  user.passwordHash = await hashPassword(normalizedNewPassword);
  const notifications = Array.isArray(user.notifications) ? user.notifications : [];
  notifications.push(createNotification({
    message: 'Your password was changed successfully.',
    type: 'success',
  }));
  user.notifications = notifications;
  user.updatedAt = new Date();
  memoryUsers.set(String(userId), user);
  return cloneUser(user);
};

const pushNotification = async (userId, { message, type = 'info' }) => {
  const notification = createNotification({ message, type });

  if (isDbReady()) {
    const user = await User.findByIdAndUpdate(userId, {
      $push: { notifications: notification },
    }, { new: true });
    if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
    return notification;
  }

  const user = memoryUsers.get(String(userId));
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
  const notifications = Array.isArray(user.notifications) ? user.notifications : [];
  notifications.push(notification);
  user.notifications = notifications;
  user.updatedAt = new Date();
  memoryUsers.set(String(userId), user);
  return notification;
};

const listNotifications = async (userId) => {
  if (isDbReady()) {
    const user = await User.findById(userId).select('notifications');
    if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
    return sortNotificationsNewestFirst(user.notifications || []);
  }

  const user = memoryUsers.get(String(userId));
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
  return sortNotificationsNewestFirst(user.notifications || []);
};

const markAllNotificationsRead = async (userId) => {
  if (isDbReady()) {
    const user = await User.findById(userId);
    if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
    user.notifications = (user.notifications || []).map((notification) => ({
      ...(typeof notification.toObject === 'function' ? notification.toObject() : notification),
      isRead: true,
    }));
    await user.save();
    return sortNotificationsNewestFirst(user.notifications || []);
  }

  const user = memoryUsers.get(String(userId));
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
  user.notifications = (user.notifications || []).map((notification) => ({
    ...notification,
    isRead: true,
  }));
  user.updatedAt = new Date();
  memoryUsers.set(String(userId), user);
  return sortNotificationsNewestFirst(user.notifications);
};

const listUsers = async ({ role, limit } = {}) => {
  const safeLimit = Number(limit) > 0 ? Number(limit) : null;

  if (isDbReady()) {
    const query = role ? { role } : {};
    const users = await User.find(query)
      .sort({ createdAt: -1 })
      .limit(safeLimit || 0);
    return users.map((user) => cloneUser(user));
  }

  let users = Array.from(memoryUsers.values());
  if (role) users = users.filter((user) => user.role === role);
  users.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  if (safeLimit) users = users.slice(0, safeLimit);
  return users.map((user) => cloneUser(user));
};

module.exports = {
  sendOtp,
  verifyOtp,
  register,
  login,
  getMe,
  updateMe,
  changePassword,
  pushNotification,
  listNotifications,
  markAllNotificationsRead,
  listUsers,
};
