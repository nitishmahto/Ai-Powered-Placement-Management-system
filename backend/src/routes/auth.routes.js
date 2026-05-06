const express = require('express');
const router = express.Router();
const { sendOtp, verifyOtp, register, login, me, updateMe, changePassword } = require('../controllers/auth.controller');
const { validate, registerSchema, loginSchema, sendOtpSchema, verifyOtpSchema, profileSchema, changePasswordSchema } = require('../middleware/validate');
const { protect } = require('../middleware/auth.middleware');

router.post('/send-otp', validate(sendOtpSchema), sendOtp);
router.post('/verify-otp', validate(verifyOtpSchema), verifyOtp);
router.post('/register', validate(registerSchema), register);
router.post('/login',    validate(loginSchema),    login);
router.get('/me',        protect, me);
router.patch('/me',      protect, validate(profileSchema), updateMe);
router.patch('/change-password', protect, validate(changePasswordSchema), changePassword);

module.exports = router;
