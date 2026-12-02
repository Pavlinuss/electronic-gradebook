const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { mkdir } = require('node:fs/promises');
const path = require('node:path');

const app = process.env.REPORT8_URL || 'http://localhost';
const output = path.resolve(__dirname, '../screens/lab8');
const project = 'gradebook-lab8';
const distro = process.env.REPORT8_WSL || 'Ubuntu-22.04';
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const escape = (text) => text.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

async function main() {
  const { chromium } = require(process.env.REPORT8_PLAYWRIGHT || 'playwright');
  const filter = `label=com.docker.compose.project=${project}`;
  const args = ['docker', 'ps', '--filter', filter];
  const containers = execFileSync('wsl.exe', ['-d', distro, '--exec', ...args], { encoding: 'utf8' }).trimEnd();
  for (const service of ['frontend', 'backend', 'backend-mongo', 'postgres', 'mongo']) {
    assert.match(containers, new RegExp(`${project}-${service}-1\\s*$`, 'm'));
  }
  const healthUrls = ['/api/health', '/api/mongo/health'].map((suffix) => `${app}${suffix}`);
  const health = await Promise.all(healthUrls.map(async (url) => {
    const response = await fetch(url);
    assert.equal(response.status, 200);
    return `${url}\nHTTP ${response.status}\n${await response.text()}`;
  }));
  const run = randomBytes(4).toString('hex');
  const email = `lab8-${run}@example.test`;
  const password = randomBytes(24).toString('base64url');
  await mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: chrome });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const terminal = async (filename, title, text) => {
      await page.setViewportSize({ width: 1320, height: 320 });
      await page.setContent(`<style>body{margin:0;background:#101724;color:#e3edf8;padding:24px;font:15px/1.6 Consolas,monospace}h1{font:600 20px Segoe UI;margin:0 0 12px;color:#91efd0}pre{margin:0;white-space:pre-wrap}</style><h1>${title}</h1><pre>${escape(text)}</pre>`);
      await page.screenshot({ path: path.join(output, filename), fullPage: true });
    };
    await terminal('01-docker-ps.png', 'Docker Engine in WSL | Actual command output', `$ ${args.join(' ')}\n\n${containers}`);
    await terminal('03-health.png', 'Live health checks via Nginx', health.join('\n\n'));
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto(app);

    const socketPaths = [];
    page.on('websocket', (socket) => socketPaths.push(new URL(socket.url()).pathname));
    for (const [database, expectedPath] of [['PostgreSQL', '/socket.io/'], ['MongoDB', '/mongo/socket.io/']]) {
      await page.getByLabel('Сервер данных').selectOption({ label: database });
      await page.getByRole('button', { name: 'Создать аккаунт' }).click();
      await page.getByLabel('Email', { exact: true }).fill(email);
      await page.getByLabel('Пароль', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
      await page.getByRole('heading', { name: 'Электронный дневник' }).waitFor();
      await page.getByLabel('Комната (предмет)').fill('Информатика');
      await page.getByRole('button', { name: 'Войти в комнату' }).click();
      await page.getByRole('status', { name: 'Статус чата' }).getByText('Комната: Информатика', { exact: false }).waitFor();
      const text = `${database}: чат работает через Nginx и Docker Compose.`;
      await page.getByLabel('Сообщение', { exact: true }).fill(text);
      await page.getByRole('button', { name: 'Отправить' }).click();
      await page.getByRole('log', { name: 'Лента чата' }).getByText(text, { exact: true }).waitFor();
      if (!socketPaths.includes(expectedPath)) {
        await page.waitForEvent('websocket', (socket) => new URL(socket.url()).pathname === expectedPath);
      }
      if (database === 'PostgreSQL') {
        await page.screenshot({ path: path.join(output, '02-browser.png'), fullPage: true });
      }
    }
    await page.getByLabel('Сервер данных').selectOption({ label: 'PostgreSQL' });
    await page.getByRole('heading', { name: 'Электронный дневник' }).waitFor();
    console.log(`Docker evidence captured; created demo user ${email} in both Compose databases.`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
