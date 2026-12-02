const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { mkdir } = require('node:fs/promises');
const path = require('node:path');
const bcrypt = require('bcrypt');
const { Client } = require('pg');
const mongoose = require('mongoose');
require('dotenv').config();

const pw = process.env.REPORT7_PLAYWRIGHT || 'playwright';
const output = path.join(__dirname, '..', 'screens', 'lab7');
const run = randomBytes(4).toString('hex');
const password = randomBytes(24).toString('base64url');
const emails = ['anna', 'boris'].map((name) => `${name}-${run}@example.test`);
const pgUrl = process.env.TEST_DATABASE_URL;
const mongoUrl = process.env.TEST_MONGO_URI;
const apiUrls = ['http://localhost:3000', 'http://localhost:3001'];
const app = 'http://localhost:5173';
const heading = 'Электронный дневник';

async function main() {
  for (const url of [pgUrl, mongoUrl]) assert.match(new URL(url).pathname, /_test$/);
  const pg = new Client({ connectionString: pgUrl });
  let browser;
  const created = [new Set(), new Set()];
  try {
    await pg.connect();
    await mongoose.connect(mongoUrl);
    const users = mongoose.connection.db.collection('users');
    await mkdir(output, { recursive: true });

    const passwordHash = await bcrypt.hash(password, 10);
    for (const email of emails) {
      await pg.query('INSERT INTO users (email, "passwordHash", role, "createdAt", "updatedAt") VALUES ($1, $2, $3, NOW(), NOW())', [email, passwordHash, 'user']);
      created[0].add(email);
      const now = new Date();
      await users.insertOne({ email, passwordHash, role: 'user', createdAt: now, updatedAt: now });
      created[1].add(email);
    }

    const { chromium } = require(pw);
    browser = await chromium.launch({ executablePath: process.env.REPORT7_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' });
    const contexts = await Promise.all(emails.map(() => browser.newContext({ viewport: { width: 1150, height: 1020 } })));
    const pages = await Promise.all(contexts.map((context) => context.newPage()));
    for (const page of pages) {
      page.setDefaultTimeout(10000);
      await page.goto(app);
    }
    const [anna, boris] = pages;
    const chat = (page) => page.locator('#subject-chat');
    const feed = (page) => chat(page).getByRole('log');
    const select = (page, api) => page.getByLabel('Сервер данных').selectOption(api);
    const message = (page, text) => feed(page).getByText(text, { exact: true });

    async function login(page, email) {
      await page.getByLabel('Email', { exact: true }).fill(email);
      await page.getByLabel('Пароль', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Войти', exact: true }).click();
      await page.getByRole('heading', { name: heading, exact: true }).waitFor();
    }
    async function join(page, room) {
      await chat(page).getByLabel('Комната (предмет)').fill(room);
      await chat(page).getByRole('button', { name: 'Войти в комнату' }).click();
      await chat(page).getByRole('status', { name: 'Статус чата' }).getByText(`Комната: ${room}`, { exact: false }).waitFor();
    }
    async function send(page, text) {
      await chat(page).getByLabel('Сообщение', { exact: true }).fill(text);
      await chat(page).getByRole('button', { name: 'Отправить' }).click();
      try {
        await message(page, text).waitFor();
      } catch (error) {
        throw new Error(`Message not displayed: ${text}\n${await chat(page).innerText()}`, { cause: error });
      }
    }
    async function capture(page, name) {
      await chat(page).screenshot({ path: path.join(output, name) });
    }

    for (const [index, api] of apiUrls.entries()) {
      await Promise.all(pages.map((page) => select(page, api)));
      await Promise.all(pages.map((page, i) => login(page, emails[i])));
      await join(anna, 'Математика');
      await join(boris, 'Математика');
      const question = 'Коллеги, кто разобрал задачу № 7?';
      const reply = 'Да, проще всего начать с графика функции.';
      await send(anna, question);
      await message(boris, question).waitFor();
      await send(boris, reply);
      await message(anna, reply).waitFor();

      if (index === 1) {
        await feed(anna).getByText(`${emails[1]} · вошёл в комнату`, { exact: true }).waitFor();
        await capture(anna, '01-sender.png');
        await capture(boris, '02-recipient.png');
        await join(boris, 'Физика');
        await feed(anna).getByText(`${emails[1]} · вышел из комнаты`, { exact: true }).waitFor();
        const privateText = 'Сообщение только для комнаты «Математика».';
        await send(anna, privateText);
        await send(boris, 'Обсуждаем лабораторную по физике.');
        assert.equal(await message(boris, privateText).count(), 0);
        assert.equal(await message(anna, 'Обсуждаем лабораторную по физике.').count(), 0);
        await capture(boris, '03-room-isolation.png');
      }
    }

    await select(anna, apiUrls[0]);
    await anna.getByRole('heading', { name: heading, exact: true }).waitFor();
    await join(anna, 'Математика');
    assert.equal(await message(anna, 'Коллеги, кто разобрал задачу № 7?').count(), 0);
    console.log('Browser exchange verified on PostgreSQL and MongoDB; switching restores only the chosen session.');
  } finally {
    await browser?.close();
    try {
      if (created[0].size) await pg.query('DELETE FROM users WHERE email = ANY($1)', [[...created[0]]]);
    } finally {
      await pg.end();
      try {
        if (created[1].size) await mongoose.connection.db.collection('users').deleteMany({ email: { $in: [...created[1]] } });
      } finally {
        await mongoose.disconnect();
      }
    }
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
