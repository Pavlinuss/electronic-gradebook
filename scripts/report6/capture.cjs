const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
require('dotenv').config({ quiet: true });
const mongoose = require('mongoose');

const root = path.resolve(__dirname, '../..');
const output = path.join(root, 'screens/lab6');
const api = 'http://localhost:3001';
const app = 'http://localhost:5173';
const viewer = 'http://localhost:4316';
const run = `report6-${Date.now()}`;
const email = `${run}@example.test`;
const password = crypto.randomBytes(24).toString('base64url');
const records = [];
let token, userId, gradeId, browser, server;
let view = {};

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (value) => JSON.stringify(value, null, 2);

function html() {
  return `<!doctype html><html><head><meta charset="utf-8"><title>Lab 6 | Genuine API evidence</title><style>
  *{box-sizing:border-box}body{margin:0;padding:32px 44px;background:#eef2f6;color:#142436;font:italic 16px Arial,sans-serif}header{border-bottom:3px solid #17665f;padding-bottom:16px;margin-bottom:20px}h1{font-size:29px;margin:10px 0}h2{font-size:17px;margin:0 0 12px}p{margin:7px 0;color:#42566a}.badge{font-size:12px;letter-spacing:1.4px;color:#17665f;font-weight:bold}.grid{display:grid;grid-template-columns:1fr 1.2fr;gap:20px;margin:16px 0}.panel{background:white;border:1px solid #ced8e2;border-radius:8px;padding:20px}pre{font:italic 14px/1.48 Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere;margin:0}.status{color:#17665f;font-weight:bold}footer{margin-top:20px;color:#53677b;font-size:13px}.wide{grid-column:1/-1}</style></head><body>
  <header><span class="badge">LAB 6 / LIVE CAPTURE / ${escape(run)}</span><h1>${escape(view.title)}</h1><p>${escape(view.description)}</p><p>Source: ${escape(view.source || api)} | Captured: ${escape(view.time || new Date().toISOString())}</p></header>
  ${(view.items || []).map((item) => `<div class="grid"><section class="panel"><h2>${escape(item.label || 'Actual HTTP request')}</h2><pre>${escape(item.request)}</pre></section><section class="panel"><h2 class="status">${escape(item.status)}</h2><pre>${escape(typeof item.response === 'string' ? item.response : json(item.response))}</pre></section></div>`).join('')}
  <footer>Local evidence viewer, not Postman or MongoDB Compass. Responses are captured from the running API; database evidence is queried directly using the MongoDB driver. Authorization tokens and passwords are never rendered.</footer></body></html>`;
}

async function call(method, route, body, expected, authenticated = true) {
  const time = new Date().toISOString();
  const response = await fetch(`${api}${route}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(authenticated ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  const result = text ? JSON.parse(text) : null;
  assert.equal(response.status, expected, `${method} ${route}: ${text}`);
  const item = { label: 'Actual HTTP request', request: `${method} ${api}${route}\n${authenticated ? 'Authorization: Bearer [not displayed]\n' : ''}${body ? `Content-Type: application/json\n\n${json(body)}` : ''}`, status: `HTTP ${response.status} ${response.statusText}`, response: result ?? '(empty response body)', time };
  if (!route.startsWith('/auth/')) records.push(item);
  return { data: result, item };
}

async function capture(page, filename, title, description, items, source) {
  view = { title, description, items, source, time: new Date().toISOString() };
  await page.goto(viewer, { waitUntil: 'networkidle' });
  await page.screenshot({ path: path.join(output, filename), fullPage: true });
  console.log(`Captured ${filename}`);
}

async function main() {
  await fs.mkdir(output, { recursive: true });
  const { chromium } = require(process.env.REPORT6_PLAYWRIGHT || 'playwright');
  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
  const db = mongoose.connection.db;
  const registered = await call('POST', '/auth/register', { email, password }, 201, false);
  userId = registered.data.id;
  assert.equal(registered.data.role, 'user');
  assert.equal(registered.data.passwordHash, undefined);
  await db.collection('users').updateOne({ _id: new mongoose.Types.ObjectId(userId), email }, { $set: { role: 'admin' } });
  token = (await call('POST', '/auth/login', { email, password }, 200, false)).data.token;
  const profile = await call('GET', '/profile', undefined, 200);
  assert.equal(profile.data.role, 'admin');
  browser = await chromium.launch({ executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(html()); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(4316, 'localhost', resolve); });

  const body = { student: `Lab6 Demo ${run}`, subject: 'MongoDB document database', value: 4, date: '2026-11-18', comment: 'Fresh CRUD evidence; isolated test record', semester: 1 };
  const created = await call('POST', '/grades', body, 201);
  gradeId = created.data.id;
  await capture(page, '02-api-post.png', 'Create a grade document', 'POST creates a new document and returns its MongoDB ObjectId as id.', [created.item]);

  await page.goto(app, { waitUntil: 'networkidle' });
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.getByRole('heading', { name: 'Электронный дневник', exact: true }).waitFor();
  await page.getByText(body.student, { exact: true }).waitFor();
  await page.screenshot({ path: path.join(output, '01-current-react-ui.png'), fullPage: true });
  console.log('Captured 01-current-react-ui.png');

  const fetched = await call('GET', `/grades/${gradeId}`, undefined, 200);
  assert.equal(fetched.data.student, body.student);
  const configSource = await fs.readFile(path.join(root, 'config/mongo.js'), 'utf8');
  const modelSource = await fs.readFile(path.join(root, 'models/mongo/index.js'), 'utf8');
  const sourceEvidence = { label: 'Actual current source: config/mongo.js', request: configSource.trim(), status: 'Actual current source: models/mongo/index.js (lines 3-8)', response: modelSource.split('\n').slice(2, 8).join('\n') };
  await capture(page, '03-api-get.png', 'Read the stored grade and current source', 'GET reads the created document. Source excerpts below are read from the current working tree, not reconstructed.', [fetched.item, sourceEvidence]);
  const updatedBody = { ...body, value: 5, semester: 2, comment: 'Updated through PUT; original ObjectId preserved' };
  const updated = await call('PUT', `/grades/${gradeId}`, updatedBody, 200);
  assert.equal(updated.data.value, 5);
  await capture(page, '04-api-put.png', 'Update the grade', 'PUT updates scalar document fields, preserving the document identity.', [updated.item]);
  const added = await call('POST', `/grades/${gradeId}/comments`, { author: 'Lab6 reviewer', text: 'Embedded comment created through the API' }, 201);
  const commentId = added.data.comments[0]._id;
  assert.ok(commentId);
  await capture(page, '05-nested-comment-create.png', 'Create an embedded comment', 'The comments array contains a real nested MongoDB subdocument with its own _id.', [added.item]);
  const nested = await call('PUT', `/grades/${gradeId}/comments/${commentId}`, { text: 'Nested text updated using the positional $ operator' }, 200);
  const liked = await call('PATCH', `/grades/${gradeId}/comments/${commentId}/like`, {}, 200);
  assert.equal(liked.data.comments[0].likes, 1);
  assert.equal(liked.data.comments[0].text, 'Nested text updated using the positional $ operator');
  await capture(page, '06-nested-update-and-like.png', 'Update and increment nested fields', 'Two genuine responses: positional nested text update, then atomic increment of likes.', [nested.item, liked.item]);

  const document = await db.collection('grades').findOne({ _id: new mongoose.Types.ObjectId(gradeId) });
  assert.equal(document.value, 5);
  assert.equal(document.comments[0].likes, 1);
  const build = await db.admin().command({ buildInfo: 1 });
  const indexes = await db.collection('grades').listIndexes().toArray();
  const dbEvidence = { label: 'Direct MongoDB driver query (not an API response)', request: `Database: ${db.databaseName}\nCollection: grades\nMongoDB server: ${build.version}\n\ndb.grades.findOne({ _id: ObjectId("${gradeId}") })\n\ndb.grades.getIndexes()`, status: 'MongoDB query succeeded', response: { document, indexes: indexes.map(({ name, key }) => ({ name, key })) } };
  records.push(dbEvidence);
  await capture(page, '07-mongodb-stored-document.png', 'Verify persisted data in MongoDB', 'Direct database read confirms scalar fields, embedded comments, ObjectIds, timestamps and indexes.', [dbEvidence], `MongoDB ${build.version} / ${db.databaseName}.grades (direct driver)`);
  const removedComment = await call('DELETE', `/grades/${gradeId}/comments/${commentId}`, undefined, 200);
  assert.deepEqual(removedComment.data.comments, []);
  const deleted = await call('DELETE', `/grades/${gradeId}`, undefined, 204);
  const missing = await call('GET', `/grades/${gradeId}`, undefined, 404);
  assert.equal(await db.collection('grades').countDocuments({ _id: new mongoose.Types.ObjectId(gradeId) }), 0);
  await capture(page, '08-api-delete-and-404.png', 'Delete and verify absence', 'DELETE returns an empty 204 response; subsequent GET returns 404. Direct MongoDB count is also zero.', [deleted.item, missing.item]);
  await fs.writeFile(path.join(output, 'evidence.json'), json({ run, capturedAt: new Date().toISOString(), api, app, database: db.databaseName, mongoVersion: build.version, gradeId, assertions: 'All passed: registration, login, profile, POST, GET, PUT, embedded POST/PUT/PATCH/DELETE, document persistence, DELETE 204, GET 404, database absence', records }));
}

main().catch((error) => { console.error(`${error.name}: ${error.message}`); process.exitCode = 1; }).finally(async () => {
  if (browser) await browser.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState === 1) {
    const db = mongoose.connection.db;
    if (gradeId) await db.collection('grades').deleteOne({ _id: new mongoose.Types.ObjectId(gradeId), student: `Lab6 Demo ${run}` });
    if (userId) await db.collection('users').deleteOne({ _id: new mongoose.Types.ObjectId(userId), email });
    console.log('Cleanup complete: only this run\'s test user and grade removed.');
  }
  await mongoose.disconnect();
});
