const Joi = require('joi');

const otpCodeSchema = Joi.string().pattern(/^\d{6}$/).messages({
  'string.pattern.base': 'OTP must be a 6 digit code',
});

const registerSchema = Joi.object({
  role: Joi.string().valid('student', 'company', 'admin').default('student'),
  username: Joi.string().pattern(/^[a-zA-Z0-9_.-]{3,30}$/).required(),
  name: Joi.when('role', {
    is: 'company',
    then: Joi.string().min(2).max(80).allow('', null),
    otherwise: Joi.string().min(2).max(50).required(),
  }),
  email: Joi.string().email().required(),
  password: Joi.string().min(8).max(100).required(),
  phone: Joi.string().min(7).max(30).required(),
  emailOtp: otpCodeSchema.required(),
  mobileOtp: otpCodeSchema.required(),
  university: Joi.string().max(120).allow('', null),
  degree: Joi.string().max(120).allow('', null),
  graduationYear: Joi.string().max(20).allow('', null),
  linkedinUrl: Joi.string().uri({ allowRelative: true }).allow('', null),
  githubUrl: Joi.string().uri({ allowRelative: true }).allow('', null),
  bio: Joi.string().max(500).allow('', null),
  companyName: Joi.when('role', {
    is: 'company',
    then: Joi.string().min(2).max(120).required(),
    otherwise: Joi.string().max(120).allow('', null),
  }),
  industry: Joi.string().max(120).allow('', null),
  hrContactName: Joi.string().max(120).allow('', null),
});

const loginSchema = Joi.object({
  identifier: Joi.string().min(3).required(),
  password: Joi.string().required(),
  role: Joi.string().valid('student', 'company', 'admin'),
});

const sendOtpSchema = Joi.object({
  type: Joi.string().valid('email', 'mobile').required(),
  value: Joi.string().min(3).required(),
});

const verifyOtpSchema = Joi.object({
  type: Joi.string().valid('email', 'mobile').required(),
  value: Joi.string().min(3).required(),
  code: otpCodeSchema.required(),
});

const profileSchema = Joi.object({
  name: Joi.string().min(2).max(50),
  username: Joi.string().pattern(/^[a-zA-Z0-9_.-]{3,30}$/),
  phone: Joi.string().max(30).allow('', null),
  university: Joi.string().max(120).allow('', null),
  degree: Joi.string().max(120).allow('', null),
  graduationYear: Joi.string().max(20).allow('', null),
  linkedinUrl: Joi.string().uri({ allowRelative: true }).allow('', null),
  githubUrl: Joi.string().uri({ allowRelative: true }).allow('', null),
  avatar: Joi.string().max(4000000).allow('', null),
  bio: Joi.string().max(500).allow('', null),
  companyName: Joi.string().max(120).allow('', null),
  industry: Joi.string().max(120).allow('', null),
  hrContactName: Joi.string().max(120).allow('', null),
}).min(1);

const changePasswordSchema = Joi.object({
  currentPassword: Joi.string().min(1).required(),
  newPassword: Joi.string().min(8).max(100).required(),
}).custom((value, helpers) => {
  if (String(value.currentPassword) === String(value.newPassword)) {
    return helpers.error('any.invalid');
  }
  return value;
}).messages({
  'any.invalid': 'New password must be different from old password',
});

const validate = (schema) => (req, res, next) => {
  const { error } = schema.validate(req.body, { abortEarly: false });
  if (error) {
    return res.status(400).json({
      message: 'Validation error',
      errors: error.details.map((d) => d.message),
    });
  }
  next();
};

module.exports = { validate, registerSchema, loginSchema, sendOtpSchema, verifyOtpSchema, profileSchema, changePasswordSchema };
