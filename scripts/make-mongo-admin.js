const { connectMongo, mongoose } = require('../config/mongo');
const { User } = require('../models/mongo');

(async () => {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) throw new Error('Usage: npm run user:admin:mongo -- email@example.com');
  await connectMongo();
  const user = await User.findOneAndUpdate({ email }, { $set: { role: 'admin' } }, { returnDocument: 'after', runValidators: true });
  if (!user) throw new Error('Register this user first');
  console.log(`Administrator enabled: ${user.email}`);
})().catch((error) => { console.error(error.message); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
