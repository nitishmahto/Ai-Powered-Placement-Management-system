const expressRateLimit = require('express-rate-limit');

function isLocalHostRequest(req) {
  const forwardedFor = String(req.headers['x-forwarded-for'] || '').trim();
  const ip = String((forwardedFor ? forwardedFor.split(',')[0] : req.ip) || '').trim();
  const host = String(req.hostname || '').trim().toLowerCase();

  return [
    '127.0.0.1',
    '::1',
    '::ffff:127.0.0.1',
  ].includes(ip) || ['localhost', '127.0.0.1'].includes(host);
}

function createLimiter({ windowMs, max, message }) {
  return expressRateLimit({
    windowMs,
    max,
    message: { message },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => process.env.NODE_ENV !== 'production' && isLocalHostRequest(req),
  });
}

const authRateLimit = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: 'Too many login or OTP requests. Please try again in a few minutes.',
});

const apiRateLimit = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: 'Too many requests, please try again later.',
});

const aiRateLimit = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: 'Too many AI requests, please slow down and try again shortly.',
});

module.exports = {
  authRateLimit,
  apiRateLimit,
  aiRateLimit,
};
