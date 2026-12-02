const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'Laba8.pdf');
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function readSource(file) {
  const filename = path.resolve(root, file);
  if (!fs.existsSync(filename)) throw new Error(`Нет обязательного файла: ${file}`);
  const text = fs.readFileSync(filename, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!text.trim()) throw new Error(`Пустой файл: ${file}`);
  return text;
}

function escapeHtml(text) {
  return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function latin(text) {
  return text.split(/(\p{Script=Latin}+(?:[\d_.\/-]+\p{Script=Latin}+)*)/gu)
    .map((part, i) => i % 2 ? `<i>${escapeHtml(part)}</i>` : escapeHtml(part)).join('');
}

function inline(markdown) {
  const token = /(`+)(.+?)\1|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|\*\*(.+?)\*\*|\*(\S(?:.*?\S)?)\*/g;
  let result = '';
  let previous = 0;
  for (const match of markdown.matchAll(token)) {
    const [raw, , code, label, url, bold, emphasis] = match;
    result += latin(markdown.slice(previous, match.index));
    if (code !== undefined) result += `<span class="inline-code">${latin(code)}</span>`;
    else if (url) result += `<a href="${escapeHtml(url)}">${latin(label)}</a>`;
    else if (bold) result += `<strong>${inline(bold)}</strong>`;
    else result += `<i>${inline(emphasis)}</i>`;
    previous = match.index + raw.length;
  }
  return result + latin(markdown.slice(previous));
}

const paragraph = text => `<p>${inline(text)}</p>`;
const codeBlock = text => `<pre>${latin(text.trimEnd())}</pre>`;

function renderBlocks(lines) {
  const blocks = [];
  let buffer = [];
  let fence = false;
  const flush = () => {
    if (buffer.length) blocks.push(paragraph(buffer.join(' ')));
    buffer = [];
  };
  for (const line of lines) {
    if (/^\s*```/.test(line)) {
      if (fence) {
        blocks.push(codeBlock(buffer.join('\n')));
        buffer = [];
      } else flush();
      fence = !fence;
    } else if (fence) buffer.push(line);
    else {
      const item = /^\s*([-*]|\d+[.)])\s+(.+)$/.exec(line);
      if (item) {
        flush();
        blocks.push(`<div class="item">${/\d/.test(item[1]) ? item[1] : '–'} ${inline(item[2])}</div>`);
      } else if (!line.trim()) flush();
      else buffer.push(line.trim());
    }
  }
  if (fence) throw new Error('Незакрытый блок кода в тексте отчёта.');
  flush();
  return blocks.join('\n');
}

function answerBlocks(source) {
  const heading = /^##\s+[^\n]*контрольн[^\n]*вопрос[^\n]*$/imu.exec(source);
  if (!heading) throw new Error('В LAB8.md не найден раздел контрольных вопросов.');
  const questions = [];
  let current;
  let fence = false;
  for (const line of source.slice(heading.index + heading[0].length).split('\n')) {
    if (!fence && /^#{1,2}\s/.test(line)) break;
    if (/^\s*```/.test(line)) fence = !fence;
    const question = !fence && /^###\s+(\d+)[.)]\s+(.+)$/.exec(line);
    if (question) {
      current = { number: Number(question[1]), title: question[2], lines: [] };
      questions.push(current);
    } else if (current) current.lines.push(line);
  }
  if (fence || questions.length !== 16 || questions.some((q, i) =>
    q.number !== i + 1 || !q.lines.some(line => line.trim()))) {
    throw new Error('Нужны 16 непустых ответов LAB8.md под заголовками «### 1. …» — «### 16. …» в исходном порядке.');
  }
  return questions.map(q => `<h3>${q.number}. ${inline(q.title)}</h3>\n${renderBlocks(q.lines)}`).join('\n');
}

function screenshotFigure(number, name, caption, required = true) {
  const file = `screens/lab8/${name}`;
  const filename = path.join(root, file);
  if (!fs.existsSync(filename)) {
    if (required) throw new Error(`Нет обязательного снимка: ${file}`);
    return '';
  }
  const png = fs.readFileSync(filename);
  if (png.length < 45 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
    || png.toString('ascii', 12, 16) !== 'IHDR' || !png.readUInt32BE(16) || !png.readUInt32BE(20)
    || png.toString('ascii', png.length - 8, png.length - 4) !== 'IEND') {
    throw new Error(`Файл не похож на корректный PNG: ${file}`);
  }
  return `<figure><img src="data:image/png;base64,${png.toString('base64')}" alt="${escapeHtml(caption)}">
    <figcaption>${latin(`Рисунок 2.${number} – ${caption}`)}</figcaption></figure>`;
}

function listing(number, caption, file) {
  return `<div class="listing-caption">${latin(`Листинг 2.${number} – ${caption} (${file})`)}</div>
    ${codeBlock(readSource(file))}`;
}

function implementationSections() {
  return `<h2>2.1 Образы приложения</h2>
  ${paragraph('Серверный Dockerfile создаёт цели `runtime` и `migrate`. Первый образ запускает оба варианта API электронного дневника: для MongoDB конфигурация переопределяет команду запуска. В `runtime` попадают только рабочие зависимости, а `migrate` сохраняет инструменты для миграций PostgreSQL. Обе цели используют непривилегированного пользователя `node`. Для клиента Node.js собирает приложение React, а Nginx раздаёт готовые статические файлы. Файлы `.dockerignore` ограничивают содержимое контекстов сборки, исключая лишние локальные файлы.')}
  ${listing(1, 'Сборка серверного образа', 'Dockerfile')}
  ${listing(2, 'Сборка клиентского образа', 'client/Dockerfile')}
  <h2>2.2 Оркестрация и дополнительные настройки</h2>
  ${paragraph('Конфигурация объединяет `frontend`, `backend`, `backend-mongo`, `migrate`, `postgres` и `mongo` в проекте `gradebook-lab8`. Сервисы обращаются друг к другу по именам внутри сети Compose; порты СУБД на хосте не публикуются. Именованные тома `postgres_data` и `mongo_data` сохраняют данные при пересоздании контейнеров. Проверки состояния и зависимости обеспечивают правильный порядок запуска; завершение `migrate` с кодом 0 является штатным для одноразовой задачи.')}
  ${paragraph('Nginx направляет запросы REST к PostgreSQL через `/api`, а к MongoDB через `/api/mongo`. Для Socket.IO используются отдельные пути `/socket.io/` и `/mongo/socket.io/`. Благодаря обратному проксированию браузер использует тот же источник для интерфейса, API и чата. Маршрут `/healthz` проверяет Nginx, `/api/health` и `/api/mongo/health` проксируют запросы проверки к соответствующим API.')}
  ${paragraph('Запуск из корня проекта: `docker compose up --build`. Интерфейс и диагностический порт API PostgreSQL публикуются только на адресе `127.0.0.1`: `FRONTEND_PORT` по умолчанию равен 80, `BACKEND_PORT` равен 5000. Шаблон `.env.docker.example` описывает параметры окружения; отдельный локальный файл можно передать ключом `--env-file`. Значения пароля и секрета JWT по умолчанию предназначены только для локальной разработки. Переменные `NODE_IMAGE`, `NGINX_IMAGE`, `POSTGRES_IMAGE` и `MONGO_IMAGE` задают исходные образы; `FRONTEND_IMAGE`, `BACKEND_IMAGE` и `MIGRATE_IMAGE` задают имена образов приложения. Такое переопределение само по себе не публикует образы в реестре.')}
  ${listing(3, 'Конфигурация сервисов Docker Compose', 'docker-compose.yml')}
  ${listing(4, 'Статические файлы и проксирование запросов через Nginx', 'client/nginx.conf')}`;
}

function buildHtml(evidence, answers, registryNotes) {
  return `<!doctype html>
<html lang="ru">
<meta charset="utf-8">
<title>Отчёт по лабораторной работе №8</title>
<style>
  @page {
    size: A4;
    margin: 2cm 1.5cm 2cm 3cm;
    @bottom-right { content: counter(page); font: 12pt "Times New Roman", serif; }
  }
  @page :first { @bottom-right { content: none; } }
  html { font: 14pt / 1.06 "Times New Roman", serif; color: #000; }
  body { margin: 0; }
  p { margin: 0; text-align: justify; text-indent: 1.25cm; orphans: 2; widows: 2; }
  h1, h2, h3 { font: bold 14pt / 1.06 "Times New Roman", serif; break-after: avoid; }
  h1 { margin: 0 0 1em; padding-left: 1.25cm; break-before: page; }
  h1.continuation { margin-top: 1em; break-before: auto; }
  h2, h3 { margin: 1em 0 .6em; padding-left: 1.25cm; }
  .title-page { position: relative; height: 25.5cm; text-align: center; }
  .title-page p { text-align: center; text-indent: 0; }
  .institution, .faculty, .department { margin-top: 1em; }
  .title-main, .signatures, .city { position: absolute; }
  .title-main { top: 9.5cm; left: 0; right: 0; }
  .signatures { top: 15.3cm; left: 9.3cm; }
  .signatures p { text-align: left; }
  .signatures p + p { margin-top: 1.5em; }
  .city { bottom: 0; left: 0; right: 0; }
  .listing-caption { margin: .75em 0 .35em; break-after: avoid; }
  pre { margin: 0 0 .65em; font: 11pt / 1.1 "Times New Roman", serif; white-space: pre-wrap;
        overflow-wrap: anywhere; tab-size: 2; orphans: 3; widows: 3; }
  .inline-code, a, p { overflow-wrap: anywhere; }
  a { color: inherit; text-decoration: underline; }
  .item { margin-left: 1.25cm; text-indent: -.55cm; break-inside: avoid; }
  figure { text-align: center; margin: .8em 0; break-inside: avoid; }
  figure img { display: block; width: auto; height: auto; max-width: 100%; max-height: 20cm; margin: auto; }
  figcaption { margin-top: .45em; }
</style>
<div class="title-page">
  <p>Министерство образования Республики Беларусь</p>
  <p class="institution">Учреждение образования<br>БЕЛОРУССКИЙ ГОСУДАРСТВЕННЫЙ УНИВЕРСИТЕТ<br>ИНФОРМАТИКИ И РАДИОЭЛЕКТРОНИКИ</p>
  <p class="faculty">Факультет информационных технологий и управления</p>
  <p class="department">Кафедра информационных технологий автоматизированных систем</p>
  <div class="title-main">
    <p><strong>ОТЧЁТ</strong><br>по лабораторной работе №8<br>по дисциплине<br>«Интернет-технологии и веб-программирование»</p>
  </div>
  <div class="signatures">
    <p>Выполнил: ст. гр. 320601<br>П. Д. Дудников</p>
    <p>Проверила: Н. В. Хаджинова</p>
  </div>
  <p class="city">Минск 2026</p>
</div>
<main>
  <h1>1 ЦЕЛЬ РАБОТЫ</h1>
  ${paragraph('Освоить сборку образов и запуск контейнеров средствами Docker, настроить совместный запуск компонентов электронного дневника в Docker Compose и проверить доступность приложения из браузера.')}
  <h1>2 ХОД РАБОТЫ</h1>
  ${implementationSections()}
  <h2>2.3 Проверка запуска</h2>
  ${paragraph('Стек запущен командой `docker compose --env-file .env.docker up --build -d --wait`. Все пять постоянных контейнеров достигли состояния `healthy`, а `migrate` завершился с кодом 0. На рисунке 2.1 приведён фактический вывод `docker ps` с фильтром по проекту; на рисунке 2.2 показано приложение на `http://localhost`. В Chrome проверены регистрация и чат по WebSocket через Nginx на обоих API.')}
  ${evidence}
  ${paragraph('После принудительного пересоздания контейнеров `postgres` и `mongo` без удаления томов одна и та же демонстрационная учётная запись осталась в каждой БД. Это подтвердили отдельные запросы к обеим базам.')}
  <h2>2.4 Реестр образов</h2>
  ${paragraph('В WSL проверена загрузка всех четырёх базовых образов напрямую из Docker Hub: `node:24-alpine`, `nginx:stable-alpine`, `postgres:16-alpine` и `mongo:8.0`. Список зеркал Docker Engine был пуст; настройки демона не менялись. Переопределение ссылок на образы предусмотрено на случай недоступности Docker Hub. Образы приложения собраны локально и не публиковались в реестре.')}
  ${registryNotes}
  <h1>3 ОТВЕТЫ НА КОНТРОЛЬНЫЕ ВОПРОСЫ</h1>
  ${answers}
  <h1 class="continuation">ВЫВОДЫ</h1>
  ${paragraph('Образы компонентов электронного дневника собраны из Dockerfile. Docker Compose запускает обе базы, миграции, два API и Nginx с React-интерфейсом. Проверка подтвердила доступность приложения, работу обоих API и сохранение записей после пересоздания контейнеров БД с прежними томами. Резервное копирование и нагрузочные испытания не проводились.')}
  <h1 class="continuation">СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ</h1>
  ${paragraph('1 Dockerfile reference [Электронный ресурс]. – Режим доступа: [https://docs.docker.com/reference/dockerfile/](https://docs.docker.com/reference/dockerfile/).')}
  ${paragraph('2 Docker Compose documentation [Электронный ресурс]. – Режим доступа: [https://docs.docker.com/compose/](https://docs.docker.com/compose/).')}
</main>
</html>`;
}

function printPdf(html) {
  if (!fs.existsSync(chrome)) throw new Error(`Chrome не найден: ${chrome}. Укажите CHROME_PATH.`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'report8-'));
  const input = path.join(dir, 'report.html');
  const tempPdf = path.join(dir, 'report.pdf');
  try {
    fs.writeFileSync(input, html, 'utf8');
    const result = spawnSync(chrome, [
      '--headless', '--disable-gpu', '--no-pdf-header-footer', '--no-first-run',
      `--user-data-dir=${path.join(dir, 'profile')}`, `--print-to-pdf=${tempPdf}`,
      pathToFileURL(input).href,
    ], { encoding: 'utf8', timeout: 90_000 });
    if (result.error) throw result.error;
    if (result.status !== 0 || !fs.existsSync(tempPdf)) {
      throw new Error(`Chrome не напечатал PDF (код ${result.status}): ${result.stderr.trim()}`);
    }
    const pdf = fs.readFileSync(tempPdf);
    if (pdf.toString('ascii', 0, 5) !== '%PDF-' || !pdf.subarray(-16).toString('ascii').includes('%%EOF')) {
      throw new Error('Chrome записал неполный PDF.');
    }
    fs.copyFileSync(tempPdf, output);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

function main(args) {
  const usage = 'Команда: node scripts/build-report8.cjs [--check] [--registry-notes <файл>]';
  const check = args[0] === '--check';
  if (check) args.shift();
  if (args.length && (args.length !== 2 || args[0] !== '--registry-notes' || args[1].startsWith('--'))) {
    throw new Error(usage);
  }
  const evidence = [
    screenshotFigure(1, '01-docker-ps.png', 'Состояние контейнеров после запуска Docker Compose'),
    screenshotFigure(2, '02-browser.png', 'Электронный дневник в браузере'),
    screenshotFigure(3, '03-health.png', 'Результаты проверки доступности сервисов', false),
  ].join('\n');
  const answers = answerBlocks(readSource('LAB8.md'));
  const registryNotes = args.length ? renderBlocks(readSource(args[1]).split('\n')) : '';
  const html = buildHtml(evidence, answers, registryNotes);
  if (check) console.log('Проверены листинги, 16 ответов и приложенные PNG; PDF не изменён.');
  else {
    printPdf(html);
    console.log(`Собран ${output}`);
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
