const app = require('./src/app');
const { connectDB } = require('./src/config/db');
const { PORT } = require('./src/config/env');

const server = app.listen(PORT, () => {
  console.log(`ai powered placement management system server running on http://localhost:${PORT}`);
  console.log(`📂 Frontend: http://localhost:${PORT}/login.html`);
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Another backend instance is already running on http://localhost:${PORT}`);
    console.error('Stop the old server first, or just use the running app in your browser.');
    process.exit(1);
  }

  console.error('Server startup failed:', err);
  process.exit(1);
});

connectDB().catch(() => {
  console.log('⚠️  MongoDB not connected — using in-memory storage (data resets on restart)');
});
