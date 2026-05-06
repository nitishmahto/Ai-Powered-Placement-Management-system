const express = require('express');
const cors = require('cors');
const path = require('path');
const { authRateLimit, apiRateLimit, aiRateLimit } = require('./middleware/rateLimit');
const authRoutes = require('./routes/auth.routes');
const aiRoutes   = require('./routes/ai.routes');
const analyticsRoutes = require('./routes/analytics.routes');
const notificationsRoutes = require('./routes/notifications.routes');
const jobsRoutes = require('./routes/jobs.routes');
const applicationsRoutes = require('./routes/applications.routes');
const adminRoutes = require('./routes/admin.routes');

const app = express();
const frontendDir = path.join(__dirname, '..', '..', 'frontend');

app.use(cors());
app.use(express.json());
app.use(express.static(frontendDir));

// API routes
app.use('/api/auth', authRateLimit, authRoutes);
app.use('/api/ai', aiRateLimit, aiRoutes);
app.use('/api/analytics', apiRateLimit, analyticsRoutes);
app.use('/api/notifications', apiRateLimit, notificationsRoutes);
app.use('/api/jobs', apiRateLimit, jobsRoutes);
app.use('/api/applications', apiRateLimit, applicationsRoutes);
app.use('/api/admin', apiRateLimit, adminRoutes);

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', time: new Date() }));

// Serve login page as default
app.get('/', (req, res) => {
  res.sendFile(path.join(frontendDir, 'login.html'));
});

// Global error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({ message: err.message || 'Internal Server Error' });
});

module.exports = app;
