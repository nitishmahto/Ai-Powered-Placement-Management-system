const authService = require('../services/auth.service');

const sendOtp = async (req, res, next) => {
  try {
    const result = await authService.sendOtp(req.body);
    res.status(200).json({ message: `OTP sent to ${result.destination}`, ...result });
  } catch (err) { next(err); }
};

const verifyOtp = async (req, res, next) => {
  try {
    const result = await authService.verifyOtp(req.body);
    res.status(200).json({ message: `${result.type === 'email' ? 'Email' : 'Mobile'} verified`, ...result });
  } catch (err) { next(err); }
};

const register = async (req, res, next) => {
  try {
    const {
      username,
      name,
      email,
      password,
      phone,
      emailOtp,
      mobileOtp,
      university,
      degree,
      role,
      graduationYear,
      linkedinUrl,
      githubUrl,
      bio,
      companyName,
      industry,
      hrContactName,
    } = req.body;
    const { user, token } = await authService.register({
      username,
      name,
      email,
      password,
      phone,
      emailOtp,
      mobileOtp,
      university,
      degree,
      role,
      graduationYear,
      linkedinUrl,
      githubUrl,
      bio,
      companyName,
      industry,
      hrContactName,
    });
    res.status(201).json({ message: 'Account created', user, token });
  } catch (err) { next(err); }
};

const login = async (req, res, next) => {
  try {
    const { identifier, password, role } = req.body;
    const { user, token } = await authService.login({ identifier, password, role });
    res.status(200).json({ message: 'Login successful', user, token });
  } catch (err) { next(err); }
};

const me = async (req, res, next) => {
  try {
    const user = req.currentUser || await authService.getMe(req.user.id);
    res.status(200).json({ user });
  } catch (err) { next(err); }
};

const updateMe = async (req, res, next) => {
  try {
    const user = await authService.updateMe(req.user.id, req.body);
    res.status(200).json({ message: 'Profile updated', user });
  } catch (err) { next(err); }
};

const changePassword = async (req, res, next) => {
  try {
    const user = await authService.changePassword(req.user.id, req.body);
    res.status(200).json({ message: 'Password changed successfully', user });
  } catch (err) { next(err); }
};

module.exports = { sendOtp, verifyOtp, register, login, me, updateMe, changePassword };
