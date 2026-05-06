const mongoose = require('mongoose');
const { DB_URI } = require('./env');

const connectDB = async () => {
  try {
    await mongoose.connect(DB_URI, {
      serverSelectionTimeoutMS: 2000,
      connectTimeoutMS: 2000,
    });
    console.log('MongoDB connected');
    return true;
  } catch (err) {
    console.error('DB connection error:', err.message);
    console.warn('Continuing without MongoDB. Auth will use in-memory storage.');
    return false;
  }
};

module.exports = { connectDB };
