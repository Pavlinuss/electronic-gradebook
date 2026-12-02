const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'Laba7.pdf');
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const screenshotDir = 'screens/lab7';
const screenshots = [
  ['01-sender.png', 'Окно браузера отправителя сообщения'],
  ['02-recipient.png', 'Окно браузера получателя в той же комнате'],
  ['03-room-isolation.png', 'Интерфейс получателя после перехода в другую комнату'],
];

function readSource(file) {
  const filename = path.join(root, file);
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

function paragraph(text) {
  return `<p>${inline(text)}</p>`;
}

function codeBlock(text) {
  return `<pre>${latin(text.trimEnd())}</pre>`;
}

function answerBlocks(source) {
  const headings = /^##\s+.*контрольн.*вопрос.*$/imu;
  const start = headings.exec(source);
  if (!start) throw new Error('В LAB7.md не найден раздел контрольных вопросов.');

  const questions = [];
  let current;
  let fence = false;
  for (const line of source.slice(start.index + start[0].length).split('\n')) {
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
    throw new Error('Нужны 16 непустых ответов LAB7.md под заголовками «### 1. …» — «### 16. …» в исходном порядке.');
  }

  return questions.map(q => {
    const blocks = [`<h3>${q.number}. ${inline(q.title)}</h3>`];
    let buffer = [];
    let list = [];
    let inCode = false;
    const flush = () => {
      if (buffer.length) blocks.push(paragraph(buffer.join(' ')));
      buffer = [];
    };
    const flushList = () => {
      if (list.length) {
        const items = list.map(([marker, value]) => `<div class="item"><span>${marker}</span> ${inline(value)}</div>`);
        blocks.push(items.join(''));
      }
      list = [];
    };
    for (const line of q.lines) {
      if (/^\s*```/.test(line)) {
        if (inCode) {
          blocks.push(codeBlock(buffer.join('\n')));
          buffer = [];
        } else {
          flush();
          flushList();
        }
        inCode = !inCode;
      } else if (inCode) buffer.push(line);
      else {
        const item = /^\s*([-*]|\d+[.)])\s+(.+)$/.exec(line);
        if (item) {
          flush();
          list.push([/\d/.test(item[1]) ? item[1] : '–', item[2]]);
        } else if (!line.trim()) {
          flush();
          flushList();
        } else if (list.length && /^\s{2,}/.test(line)) {
          list.at(-1)[1] += ` ${line.trim()}`;
        } else {
          flushList();
          buffer.push(line.trim());
        }
      }
    }
    flush();
    flushList();
    return blocks.join('\n');
  }).join('\n');
}

function screenshotFigures() {
  return screenshots.map(([name, caption], i) => {
    const file = `${screenshotDir}/${name}`;
    const filename = path.join(root, file);
    if (!fs.existsSync(filename)) {
      if (i < 2) throw new Error(`Нет обязательного снимка: ${file}`);
      return '';
    }
    const png = fs.readFileSync(filename);
    if (png.length < 45 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a'
      || png.toString('ascii', 12, 16) !== 'IHDR' || !png.readUInt32BE(16) || !png.readUInt32BE(20)
      || png.toString('ascii', png.length - 8, png.length - 4) !== 'IEND') {
      throw new Error(`Файл не похож на корректный PNG: ${file}`);
    }
    return `<figure><img src="data:image/png;base64,${png.toString('base64')}" alt="${escapeHtml(caption)}">
      <figcaption>${latin(`Рисунок 2.${i + 2} – ${caption}`)}</figcaption></figure>`;
  }).filter(Boolean);
}

function listing(number, caption, file) {
  return `<div class="listing-caption">${latin(`Листинг 2.${number} – ${caption} (${file})`)}</div>
    ${codeBlock(readSource(file))}`;
}

function buildHtml(figures, answers) {
  return `<!doctype html>
<html lang="ru">
<meta charset="utf-8">
<title>Отчёт по лабораторной работе №7</title>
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
  .inline-code, a { overflow-wrap: anywhere; }
  a { color: inherit; text-decoration: underline; }
  .item { margin-left: 1.25cm; text-indent: -.55cm; break-inside: avoid; }
  figure { text-align: center; margin: .8em 0; break-inside: avoid; }
  figure img { display: block; width: auto; height: auto; max-width: 100%; max-height: 20cm; margin: auto; }
  figcaption { margin-top: .45em; }
  .scheme { display: grid; grid-template-columns: 1fr auto 1.35fr auto 1fr; align-items: center; gap: .12cm; }
  .scheme-node { border: 1px solid black; padding: .32em; font-size: 12pt; }
</style>
<div class="title-page">
  <p>Министерство образования Республики Беларусь</p>
  <p class="institution">Учреждение образования<br>БЕЛОРУССКИЙ ГОСУДАРСТВЕННЫЙ УНИВЕРСИТЕТ<br>ИНФОРМАТИКИ И РАДИОЭЛЕКТРОНИКИ</p>
  <p class="faculty">Факультет информационных технологий и управления</p>
  <p class="department">Кафедра информационных технологий автоматизированных систем</p>
  <div class="title-main">
    <p><strong>ОТЧЁТ</strong><br>по лабораторной работе №7<br>по дисциплине<br>«Интернет-технологии и веб-программирование»</p>
  </div>
  <div class="signatures">
    <p>Выполнил: ст. гр. 320601<br>П. Д. Дудников</p>
    <p>Проверила: Н. В. Хаджинова</p>
  </div>
  <p class="city">Минск 2026</p>
</div>
<main>
  <h1>1 ЦЕЛЬ РАБОТЫ</h1>
  ${paragraph('Освоить двусторонний обмен данными в реальном времени с помощью WebSocket на примере Socket.IO. Добавить в электронный дневник чат по предметам: вход в комнату, отправку и получение сообщений без перезагрузки страницы и разделение потоков сообщений по комнатам.')}
  <h1>2 ХОД РАБОТЫ</h1>
  <h2>2.1 Схема взаимодействия</h2>
  ${paragraph('После входа React-клиент открывает соединение Socket.IO с тем же сервером, который выбран для HTTP API дневника: PostgreSQL на порту 3000 или MongoDB на порту 3001 (локальные значения по умолчанию). Socket.IO может начать обмен через HTTP long polling и перейти на WebSocket; при недоступности перехода обмен может продолжаться через polling [1, 2].')}
  <figure>
    <div class="scheme" aria-label="Схема обмена между клиентами через сервер">
      <div class="scheme-node">Браузер А<br><i>React</i></div>
      <span>⇄</span>
      <div class="scheme-node">Сервер <i>Node.js</i><br><i>Socket.IO</i><br>Комната предмета</div>
      <span>⇄</span>
      <div class="scheme-node">Браузер Б<br><i>React</i></div>
    </div>
    <figcaption>Рисунок 2.1 – Обмен сообщениями через сервер в пределах комнаты</figcaption>
  </figure>
  ${paragraph('Схема показывает обмен на одном выбранном сервере. Комнаты создаются при входе и не зависят от записей оценок. История сообщений не сохраняется в БД. Одноимённые комнаты на разных экземплярах сервера не образуют общую комнату.')}
  <h2>2.2 Серверная обработка событий</h2>
  ${paragraph('Сервер извлекает JWT из `socket.handshake.auth.token` и устанавливает автора по данным подтверждённой учётной записи. Команда `room:join` выбирает комнату, `room:leave` покидает её. При `chat:send` сервер проверяет текст и рассылает `chat:message` всем участникам текущей комнаты, включая отправителя; для входа и ухода используется `room:presence`. Подтверждение `ack` сообщает об обработке команды сервером, а не о прочтении сообщения.')}
  ${listing(1, 'Обработчики чата на сервере', 'socket-chat.js')}
  <h2>2.3 Клиентский компонент чата</h2>
  ${paragraph('Компонент React связывает форму выбора комнаты и ввода сообщения с событиями Socket.IO. Пользователь видит состояние соединения и ленту сообщений. Подключение, подписки и очистка при смене сессии или размонтировании показаны в листинге компонента [3].')}
  ${listing(2, 'Компонент чата по предметам', 'client/src/components/SubjectChat.jsx')}
  <h2>2.4 Демонстрация работы чата</h2>
  ${paragraph('На рисунках 2.2 и 2.3 приведены окна отправителя и получателя. В обоих окнах указана одна комната и отображаются реплики обоих участников. Снимки показывают состояние интерфейса в конкретном запуске; они не заменяют проверку восстановления соединения или нагрузочное тестирование.')}
  ${figures.slice(0, 2).join('\n')}
  ${figures[2] ? paragraph('На рисунке 2.4 получатель находится в другой комнате: лента отображает событие входа и реплику этой комнаты.') + figures[2] : ''}
  <h1>3 ОТВЕТЫ НА КОНТРОЛЬНЫЕ ВОПРОСЫ</h1>
  ${answers}
  <h1 class="continuation">ВЫВОДЫ</h1>
  ${paragraph('В электронный дневник добавлен чат по предметам на Socket.IO. Серверные обработчики реализуют событийный обмен, а компонент React позволяет выбирать комнату и работать с сообщениями без перезагрузки страницы.')}
  ${paragraph('Обмен ограничивается участниками выбранной комнаты. В отчёте схема описывает принцип маршрутизации, листинги показывают реализацию, а снимки фиксируют состояние интерфейса во время проверки.')}
  <h1 class="continuation">СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ</h1>
  ${paragraph('1 Socket.IO Documentation [Электронный ресурс]. – Режим доступа: [https://socket.io/docs/v4/](https://socket.io/docs/v4/).')}
  ${paragraph('2 MDN Web Docs: WebSocket API [Электронный ресурс]. – Режим доступа: [https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API).')}
  ${paragraph('3 React: useEffect [Электронный ресурс]. – Режим доступа: [https://react.dev/reference/react/useEffect](https://react.dev/reference/react/useEffect).')}
</main>
</html>`;
}

function printPdf(html) {
  if (!fs.existsSync(chrome)) throw new Error(`Chrome не найден: ${chrome}. Укажите CHROME_PATH.`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'report7-'));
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
    if (!pdf.subarray(0, 5).equals(Buffer.from('%PDF-')) ||
        !pdf.subarray(-16).toString('ascii').includes('%%EOF')) throw new Error('Chrome записал неполный PDF.');
    fs.copyFileSync(tempPdf, output);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

function main(args) {
  if (args.length && (args.length !== 1 || args[0] !== '--check')) {
    throw new Error('Команда: node scripts/build-report7.cjs [--check]');
  }
  const figures = screenshotFigures();
  const answers = answerBlocks(readSource('LAB7.md'));
  const html = buildHtml(figures, answers);
  if (args[0] === '--check') console.log('Проверены исходники, 16 ответов и приложенные PNG; PDF не изменён.');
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
