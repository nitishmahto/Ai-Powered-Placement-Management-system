const { verifyToken } = require('../utils/jwt');
const authService = require('../services/auth.service');

const protect = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'No token provided' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = verifyToken(token);
    const user = await authService.getMe(decoded.id);
    req.user = {
      ...decoded,
      ...user,
      id: String(user._id || decoded.id),
    };
    req.currentUser = user;
    next();
  } catch (err) {
    if (err?.status === 404) {
      return res.status(401).json({ message: 'User not found for this token' });
    }
    res.status(401).json({ message: 'Invalid or expired token' });
  }
};

module.exports = { protect };
