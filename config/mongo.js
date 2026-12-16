require('dotenv').config();
const mongoose = require('mongoose');

async function connectMongo(uri = process.env.MONGO_URI) {
  if (!uri) throw new Error('Set MONGO_URI in .env');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
  const { Grade, User } = require('../models/mongo');
  await Promise.all([Grade.init(), User.init()]);
  return mongoose.connection;
}

module.exports = { connectMongo, mongoose };
