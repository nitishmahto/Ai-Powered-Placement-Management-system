const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  message:   { type: String, required: true, trim: true },
  type:      { type: String, enum: ['info', 'success', 'warning'], default: 'info' },
  isRead:    { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now },
}, { _id: true });

const userSchema = new mongoose.Schema({
  name:           { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
  username:       { type: String, unique: true, sparse: true, lowercase: true, trim: true, minlength: 3, maxlength: 30 },
  email:          { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash:   { type: String, required: true },
  role:           { type: String, enum: ['student', 'company', 'admin'], default: 'student' },
  phone:          { type: String, trim: true },
  emailVerified:  { type: Boolean, default: false },
  mobileVerified: { type: Boolean, default: false },
  university:     { type: String, trim: true },
  degree:         { type: String, trim: true },
  graduationYear: { type: String, trim: true },
  linkedinUrl:    { type: String, trim: true },
  githubUrl:      { type: String, trim: true },
  avatar:         { type: String, trim: true },
  bio:            { type: String, trim: true, maxlength: 500 },
  companyName:    { type: String, trim: true },
  industry:       { type: String, trim: true },
  hrContactName:  { type: String, trim: true },
  notifications:  { type: [notificationSchema], default: [] },
}, { timestamps: true });
userSchema.methods.toJSON = function () {
  const obj = this.toObject(); delete obj.passwordHash; return obj;
};
module.exports = mongoose.model('User', userSchema);
