const mongoose = require('mongoose');

const commentSchema = new mongoose.Schema({
  author: { type: String, required: true, trim: true, maxlength: 100 },
  text: { type: String, required: true, trim: true, maxlength: 1000 },
  likes: { type: Number, default: 0, min: 0, validate: Number.isSafeInteger },
  createdAt: { type: Date, default: Date.now, immutable: true },
}, { strict: 'throw' });

const gradeSchema = new mongoose.Schema({
  student: { type: String, required: true, trim: true, maxlength: 100 },
  subject: { type: String, required: true, trim: true, maxlength: 100 },
  value: { type: Number, required: true, min: 2, max: 5, validate: Number.isInteger },
  date: {
    type: String, required: true,
    validate: (value) => /^\d{4}-\d{2}-\d{2}$/.test(value)
      && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
      && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value,
  },
  comment: { type: String, default: '', trim: true, maxlength: 1000 },
  semester: { type: Number, enum: [1, 2], default: 1 },
  // Comments belong to a grade and are deleted together with the parent document.
  comments: { type: [commentSchema], default: [] },
}, { strict: 'throw', timestamps: true, toJSON: { transform: publicDocument } });

gradeSchema.index({ student: 1, subject: 1 });

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254,
    match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, unique: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['user', 'admin'], default: 'user' },
}, { strict: 'throw', timestamps: true, toJSON: { transform: publicDocument } });

function publicDocument(doc, value) {
  value.id = value._id.toString();
  delete value._id;
  delete value.__v;
  delete value.passwordHash;
  return value;
}

module.exports = {
  Grade: mongoose.model('MongoGrade', gradeSchema, 'grades'),
  User: mongoose.model('MongoUser', userSchema, 'users'),
};
