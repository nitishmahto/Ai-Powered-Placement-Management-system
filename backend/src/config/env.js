const path = require('path');

require('dotenv').config({
  path: path.resolve(__dirname, '../../.env'),
});

const required = ['JWT_SECRET', 'DB_URI'];
required.forEach((key) => {
  if (!process.env[key]) throw new Error(`Missing env variable: ${key}`);
});

module.exports = {
  PORT: process.env.PORT || 5000,
  JWT_SECRET: process.env.JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  DB_URI: process.env.DB_URI,
  NODE_ENV: process.env.NODE_ENV || 'development',
  OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL || 'http://localhost:11434/api/chat',
  OLLAMA_MODEL: process.env.OLLAMA_MODEL || 'llama3.2:1b',
  OTP_EXPIRY_MINUTES: Number(process.env.OTP_EXPIRY_MINUTES || 10),
  OTP_ALLOW_LOCAL_FALLBACK: String(process.env.OTP_ALLOW_LOCAL_FALLBACK || 'false').toLowerCase() === 'true',
  EMAIL_USER: String(process.env.EMAIL_USER || '').trim(),
  EMAIL_PASS: String(process.env.EMAIL_PASS || '').replace(/\s+/g, ''),
  EMAIL_FROM: String(process.env.EMAIL_FROM || process.env.EMAIL_USER || '').trim(),
  TWILIO_ACCOUNT_SID: String(process.env.TWILIO_ACCOUNT_SID || '').trim(),
  TWILIO_AUTH_TOKEN: String(process.env.TWILIO_AUTH_TOKEN || '').trim(),
  TWILIO_FROM: String(process.env.TWILIO_FROM || '').trim(),
};
