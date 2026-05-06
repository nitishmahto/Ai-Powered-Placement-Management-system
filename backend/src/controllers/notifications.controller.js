const authService = require('../services/auth.service');

const getNotifications = async (req, res, next) => {
  try {
    const notifications = await authService.listNotifications(req.user.id);
    res.status(200).json({ notifications });
  } catch (err) {
    next(err);
  }
};

const markAllRead = async (req, res, next) => {
  try {
    const notifications = await authService.markAllNotificationsRead(req.user.id);
    res.status(200).json({ message: 'All notifications marked as read', notifications });
  } catch (err) {
    next(err);
  }
};

module.exports = { getNotifications, markAllRead };
