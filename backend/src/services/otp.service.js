const crypto = require('crypto');
const nodemailer = require('nodemailer');
const {
  OTP_EXPIRY_MINUTES,
  OTP_ALLOW_LOCAL_FALLBACK,
  EMAIL_USER,
  EMAIL_PASS,
  EMAIL_FROM,
  TWILIO_ACCOUNT_SID,
  TWILIO_AUTH_TOKEN,
  TWILIO_FROM,
} = require('../config/env');

const otpStore = new Map();
let transporter;
const isLocalFallbackEnabled = OTP_ALLOW_LOCAL_FALLBACK;

const createError = (message, status = 400) => Object.assign(new Error(message), { status });

const keyFor = (type, value) => `${type}:${value}`;

const cleanupExpired = () => {
  const now = Date.now();
  for (const [key, record] of otpStore.entries()) {
    if (record.expiresAt <= now) otpStore.delete(key);
  }
};

const generateOtp = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

const normalizeDestination = (type, value) => {
  const raw = String(value || '').trim();
  if (!raw) throw createError(`${type === 'email' ? 'Email' : 'Mobile number'} is required`);

  if (type === 'email') {
    const email = raw.toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw createError('Enter a valid email address');
    return email;
  }

  const digits = raw.replace(/\D/g, '');
  let normalized = '';

  if (raw.startsWith('+')) normalized = `+${digits}`;
  else if (digits.length === 10) normalized = `+91${digits}`;
  else normalized = `+${digits}`;

  if (!/^\+\d{7,15}$/.test(normalized)) {
    throw createError('Enter mobile number with country code, for example +919876543210');
  }
  return normalized;
};

const maskDestination = (type, value) => {
  if (type === 'email') {
    const [name, domain] = value.split('@');
    return `${name.slice(0, 2)}***@${domain}`;
  }
  return `${value.slice(0, 3)}*****${value.slice(-2)}`;
};

const getTransporter = () => {
  if (!EMAIL_USER || !EMAIL_PASS) {
    throw createError('Email OTP is not configured. Add EMAIL_USER and EMAIL_PASS in backend/.env', 503);
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      service: 'gmail',
      auth: { user: EMAIL_USER, pass: EMAIL_PASS },
    });
  }

  return transporter;
};

const formatEmailProviderError = (error) => {
  const raw = String(error?.message || '').trim();
  const normalized = raw.toLowerCase();

  if (
    normalized.includes('invalid login')
    || normalized.includes('username and password not accepted')
    || normalized.includes('badcredentials')
    || normalized.includes('535-5.7.8')
  ) {
    return createError(
      'Gmail rejected EMAIL_USER or EMAIL_PASS. Generate a fresh Gmail App Password, update backend/.env, then restart the backend.',
      503,
    );
  }

  if (
    normalized.includes('eacces')
    || normalized.includes('connect eacces')
    || normalized.includes('econnrefused')
    || normalized.includes('etimedout')
  ) {
    return createError(
      'Unable to connect to Gmail SMTP right now. Check your internet, firewall, antivirus, or mail provider access, then try again.',
      503,
    );
  }

  return createError(raw || 'Failed to send email OTP', 503);
};

const validateTwilioConfig = () => {
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM) {
    throw createError('SMS OTP is not configured. Add Twilio credentials in backend/.env', 503);
  }
  if (!/^AC[a-zA-Z0-9]{32}$/.test(TWILIO_ACCOUNT_SID.trim())) {
    throw createError('Twilio Account SID looks invalid. It should start with AC and be 34 characters long.', 503);
  }
  if (!/^[a-zA-Z0-9]{32}$/.test(TWILIO_AUTH_TOKEN.trim())) {
    throw createError('Twilio Auth Token looks invalid. It should be 32 characters long.', 503);
  }
  if (!/^\+\d{7,15}$/.test(TWILIO_FROM.trim())) {
    throw createError('Twilio From number looks invalid. Use E.164 format like +14155552671.', 503);
  }
};

const sendEmailOtp = async (email, code) => {
  const mailer = getTransporter();
  const minutes = OTP_EXPIRY_MINUTES;
  try {
    await mailer.sendMail({
      from: EMAIL_FROM || EMAIL_USER,
      to: email,
      subject: 'AI Powered Placement Management System verification code',
      text: `Your AI Powered Placement Management System verification code is ${code}. It expires in ${minutes} minutes.`,
      html: `
        <div style="font-family:Arial,sans-serif;line-height:1.6;color:#0f172a">
          <h2 style="margin-bottom:8px">AI Powered Placement Management System verification</h2>
          <p>Your verification code is:</p>
          <div style="font-size:28px;font-weight:700;letter-spacing:6px;margin:16px 0">${code}</div>
          <p>This code expires in ${minutes} minutes.</p>
        </div>
      `,
    });
  } catch (error) {
    throw formatEmailProviderError(error);
  }
};

const sendMobileOtp = async (mobile, code) => {
  validateTwilioConfig();

  const auth = Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');
  const body = new URLSearchParams({
    To: mobile,
    From: TWILIO_FROM,
    Body: `Your ai powered placement management system verification code is ${code}. It expires in ${OTP_EXPIRY_MINUTES} minutes.`,
  });

  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw createError(err.message || 'Failed to send SMS OTP', response.status || 502);
  }
};

const saveOtp = (type, value, code) => {
  otpStore.set(keyFor(type, value), {
    code,
    verified: false,
    expiresAt: Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000,
  });
};

const buildOtpResponse = (type, normalized, extras = {}) => ({
  type,
  destination: maskDestination(type, normalized),
  expiresInMinutes: OTP_EXPIRY_MINUTES,
  ...extras,
});

const getRecord = (type, value) => {
  cleanupExpired();
  return otpStore.get(keyFor(type, value));
};

const sendOtp = async ({ type, value }) => {
  const normalized = normalizeDestination(type, value);
  const code = generateOtp();

  try {
    if (type === 'email') await sendEmailOtp(normalized, code);
    else await sendMobileOtp(normalized, code);

    saveOtp(type, normalized, code);
    return buildOtpResponse(type, normalized);
  } catch (error) {
    if (!isLocalFallbackEnabled) throw error;

    console.warn(`[otp] ${type} delivery failed, switching to local fallback: ${error.message}`);
    console.log(`[otp] Local ${type} OTP for ${normalized}: ${code}`);

    saveOtp(type, normalized, code);
    return buildOtpResponse(type, normalized, {
      delivery: 'local',
      devCode: code,
      message: `${type === 'email' ? 'Email' : 'Mobile'} provider is unavailable right now. Local OTP generated for testing.`,
    });
  }
};

const verifyOtp = async ({ type, value, code }) => {
  const normalized = normalizeDestination(type, value);
  const record = getRecord(type, normalized);
  if (!record) throw createError('OTP expired or not found. Please send a new OTP.');
  if (record.code !== String(code).trim()) throw createError('Invalid OTP code');

  otpStore.set(keyFor(type, normalized), { ...record, verified: true });
  return { type, destination: maskDestination(type, normalized), verified: true };
};

const consumeOtp = ({ type, value, code }) => {
  const normalized = normalizeDestination(type, value);
  const record = getRecord(type, normalized);
  if (!record) throw createError('OTP expired or not found. Please send a new OTP.');

  const entered = String(code || '').trim();
  if (!record.verified && record.code !== entered) {
    throw createError('OTP verification failed');
  }

  otpStore.delete(keyFor(type, normalized));
  return normalized;
};

module.exports = { normalizeDestination, sendOtp, verifyOtp, consumeOtp };
