"""Build the laboratory report on the original title-page template."""
from pathlib import Path
from copy import deepcopy
import re
import textwrap
import json
from docx import Document
from docx.shared import Cm, Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'Laba6.docx'
doc = Document(ROOT / 'laba2.docx')
# Keep the original title page, including its tab stops and direct formatting.
for child in list(doc.element.body)[43:]:
    if child.tag != qn('w:sectPr'):
        doc.element.body.remove(child)
for p in doc.paragraphs:
    if '№2' in p.text:
        replacement = p.text.replace('№2', '№6')
        p.runs[0].text = replacement
        for r in p.runs[1:]:
            r.text = ''
    for r in p.runs:
        if '№2' in r.text:
            r.text = r.text.replace('№2', '№6')
    # Title-page page breaks from the old report are removed; the first section supplies one.
    for br in list(p._p.xpath('.//w:br[@w:type="page"]')):
        br.getparent().remove(br)

normal = doc.styles['Normal']
normal.font.name = 'Times New Roman'
normal.font.size = Pt(14)
normal.paragraph_format.line_spacing = 1
normal.paragraph_format.space_before = Pt(0)
normal.paragraph_format.space_after = Pt(0)
for s in doc.sections:
    s.page_width, s.page_height = Cm(21), Cm(29.7)
    s.left_margin, s.right_margin = Cm(3), Cm(1.5)
    s.top_margin, s.bottom_margin = Cm(2), Cm(2)
    s.different_first_page_header_footer = True
    for footer in (s.footer, s.first_page_footer):
        for child in list(footer._element):
            footer._element.remove(child)
        footer._element.append(OxmlElement('w:p'))
    p = s.footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p.paragraph_format.first_line_indent = Cm(0)
    field = OxmlElement('w:fldSimple')
    field.set(qn('w:instr'), 'PAGE')
    p._p.append(field)


def para(text='', bold=False, center=False, indent=True, keep=False):
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER if center else WD_ALIGN_PARAGRAPH.JUSTIFY
    f = p.paragraph_format
    f.first_line_indent = Cm(1.25 if indent and not center else 0)
    f.line_spacing = 1
    f.space_before = f.space_after = Pt(0)
    f.keep_with_next = keep
    f.keep_together = False
    p.add_run(text).bold = bold
    return p


def heading(text, new=False, center=False):
    p = para(text, bold=True, center=center, keep=True)
    p.style = doc.styles['Heading 1' if new else 'Heading 2']
    for r in p.runs:
        r.font.name = 'Times New Roman'
        r.font.size = Pt(14)
        from docx.shared import RGBColor
        r.font.color.rgb = RGBColor(0, 0, 0)
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER if center else WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.page_break_before = new
    node = OxmlElement('w:suppressAutoHyphens')
    p._p.get_or_add_pPr().append(node)
    para('', keep=True)
    return p


def code(text):
    for line in text.strip('\n').splitlines():
        for chunk in textwrap.wrap(line, width=66, subsequent_indent='    ',
                                   replace_whitespace=False, drop_whitespace=False) or ['']:
            p = para(chunk, indent=False)
            p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    para()


def figure(filename, number, title, intro):
    path = ROOT / 'screens' / 'lab6' / filename
    if not path.exists():
        raise FileNotFoundError(path)
    para(f'{intro} Результат представлен на рисунке {number}.', keep=True)
    para('', keep=True)
    p = para(center=True, keep=True)
    p.add_run().add_picture(str(path), width=Cm(16.0))
    para('', keep=True)
    p = para(f'Рисунок {number} – {title}', center=True)
    node = OxmlElement('w:suppressAutoHyphens')
    p._p.get_or_add_pPr().append(node)
    para()


heading('1 ЦЕЛЬ РАБОТЫ', new=True)
para('Освоение работы с документно-ориентированной базой данных MongoDB: подключение к серверному приложению Node.js, определение схем и моделей средствами ODM Mongoose, выполнение CRUD-операций и атомарное изменение вложенных документов. Разработка альтернативного способа хранения данных курсового проекта «Система для ведения электронного дневника успеваемости» в дополнение к реализации на PostgreSQL.')
para('Индивидуальный вариант – 18. Программная реализация размещена в ветке 26 репозитория электронного дневника. Для развёртывания выбрана предусмотренная заданием локальная MongoDB Community в контейнере Docker внутри WSL; облачный кластер Atlas не используется.')

heading('2 ХОД РАБОТЫ', new=True)
heading('2.1 Сравнение реляционной и документной моделей')
para('В PostgreSQL информация представляется строками таблиц с заданными типами столбцов, ограничениями и внешними ключами. Для независимых сущностей и связей обычно проектируют отдельные таблицы; объединение выполняют SQL-запросами. Такой подход удобен при сложной отчётности и строгой ссылочной целостности.')
para('MongoDB хранит BSON-документы в коллекциях. Один документ может содержать массив и вложенные объекты, поэтому данные, используемые совместно, можно читать и обновлять как единый агрегат. Документная модель не отменяет валидацию: в работе обязательные поля, допустимые значения и неизвестные свойства контролируются схемами Mongoose [1], [2].')
para('Для дневника агрегатом выбрана оценка. В SQL-версии хранится текстовый комментарий comment; дополнительное обсуждение в реляционной схеме потребовало бы таблицы комментариев с внешним ключом. В MongoDB обсуждение хранится массивом comments внутри оценки. В существующей PostgreSQL-версии отдельная таблица обсуждений не создавалась: сравнение описывает альтернативное проектирование, а не несуществующую миграцию.')
para('Отличаются форма хранения, язык запросов, способ задания структуры и представление связей. Идентификатор SQL-оценки является числом, а MongoDB использует ObjectId. MongoDB также поддерживает агрегации, соединение через $lookup и транзакции при соответствующей конфигурации; утверждение об отсутствии этих возможностей было бы неверным.')
para('Преимущество встраивания – совместное чтение и атомарные изменения одного документа без отдельного соединения. Недостатки – рост документа до ограничения 16 МиБ и конкуренция обновлений родительской записи. Для большого обсуждения с независимой пагинацией целесообразна отдельная коллекция.')

heading('2.2 Подключение MongoDB в среде Windows и WSL')
para('Приложение Node.js работает в Windows, а MongoDB 8 развёрнута в Ubuntu-22.04 через Docker Engine. Порт 27017 опубликован только на локальном интерфейсе; данные сохраняются в именованном томе gradebook_mongo. Проверка состояния контейнера выполняется командой ping в mongosh. Перезапуск контейнера не требует повторного создания схем SQL или запуска миграций Sequelize.')
code('wsl -d Ubuntu-22.04 -- docker compose\n  -f /mnt/c/Users/user/itivp2/compose.mongo.yml\n  up -d --wait\nnpm install mongoose\nnpm run start:mongo')
para('Строка подключения читается из MONGO_URI в локальном .env. В отчёте приводится только локальный URI без пароля; JWT_SECRET, пароли пользователей и токены не публикуются. API MongoDB использует порт 3001, а PostgreSQL API остаётся доступным через отдельный server.js [3].')
code('MONGO_URI=mongodb://127.0.0.1:27017/electronic_gradebook\nMONGO_PORT=3001\nCLIENT_ORIGIN=http://localhost:5173')
para('Подключение вынесено в config/mongo.js. Сервер начинает слушать HTTP-порт после успешного mongoose.connect() и инициализации моделей и индексов. При ошибке запуска выводится безопасное сообщение без строки подключения.')
code((ROOT / 'config/mongo.js').read_text(encoding='utf-8'))

heading('2.3 Схемы и модели электронного дневника')
para('В models/mongo/index.js определены модели MongoGrade и MongoUser с явно заданными коллекциями grades и users. Поля оценки: student, subject, value, date, comment, semester, comments, createdAt и updatedAt. Шкала от двух до пяти сохранена из существующего API проекта, семестр допускает значения 1 и 2.')
para('Строковая дата имеет формат YYYY-MM-DD и проходит проверку реального календарного значения. Имена ученика и предмета ограничены 100 символами, тексты комментариев – 1000 символами. Для схем включён strict: \'throw\', а входные данные маршрутов дополнительно проверяются по списку разрешённых полей.')
code("const commentSchema = new mongoose.Schema({\n  author: { type: String, required: true,\n    trim: true, maxlength: 100 },\n  text: { type: String, required: true,\n    trim: true, maxlength: 1000 },\n  likes: { type: Number, default: 0, min: 0,\n    validate: Number.isSafeInteger },\n  createdAt: { type: Date, default: Date.now,\n    immutable: true },\n}, { strict: 'throw' });\n// Fragment of gradeSchema:\ncomments: { type: [commentSchema], default: [] }")
para('Приведён фрагмент фактической схемы: comments является полем gradeSchema, а не самостоятельной коллекцией. У каждого элемента массива есть собственный ObjectId. При сериализации корневой _id преобразуется в id, а служебный __v и passwordHash исключаются. Поддокументы сохраняют поле _id.')
para('Для оценок определён составной индекс { student: 1, subject: 1 }, для email пользователя – уникальный индекс. Составной индекс не гарантирует ускорение любого запроса: текущий регистронезависимый фильтр следует оценивать через explain на реальных объёмах данных.')

heading('2.4 Авторизация и CRUD-маршруты')
para('Регистрация принимает email и password, сохраняет хеш bcrypt и назначает только роль user. Вход выдаёт JWT сроком на один час. Middleware проверяет подпись и получает пользователя из MongoDB, поэтому права берутся из актуального состояния базы. Пользователь user читает данные, администратор выполняет изменения. Администратор назначается локальной командой, а не параметром публичной регистрации.')
code('npm run user:admin:mongo -- lab6@example.com')
para('Реализованы пять основных операций: GET /grades – список через find(); GET /grades/:id – поиск через findById(); POST /grades – создание через create(); PUT /grades/:id – изменение через findByIdAndUpdate(); DELETE /grades/:id – удаление через findByIdAndDelete(). Корректность 24-символьного ObjectId проверяется до обращения к модели.')
code("const grade = await Grade.create(data);\nres.location(`/grades/${grade.id}`)\n  .status(201).json(grade);\n\nconst updated = await Grade.findByIdAndUpdate(\n  req.params.id, { $set: data },\n  { returnDocument: 'after', runValidators: true }\n);\n\nconst removed = await Grade.findByIdAndDelete(\n  req.params.id\n);\nif (!removed) {\n  return res.status(404).json({ error: 'Grade not found' });\n}\nres.status(204).end();")
para('Фрагмент объединяет ключевые выражения отдельных обработчиков. PUT заменяет основные поля оценки, но не стирает массив comments. Удаление возвращает HTTP 204 без тела для совместимости с React; удалённый документ при этом возвращается методом Mongoose внутри обработчика. Отсутствующая запись даёт 404, некорректный документ – 400, отсутствие авторизации – 401, недостаточные права – 403, повторный email – 409.')

heading('2.5 Вложенные документы и атомарные операции')
para('Добавление комментария выполняется через POST /grades/:id/comments и $push. PUT /grades/:id/comments/:commentId изменяет только текст найденного элемента массива. PATCH /grades/:id/comments/:commentId/like увеличивает likes на единицу. DELETE /grades/:id/comments/:commentId удаляет поддокумент оператором $pull. Эти операции доступны администратору [4].')
code("const filter = {\n  _id: req.params.id,\n  'comments._id': req.params.commentId\n};\nawait Grade.findOneAndUpdate(filter,\n  { $inc: { 'comments.$.likes': 1 } },\n  { returnDocument: 'after', runValidators: true }\n);")
para('Позиционный оператор $ указывает на элемент массива, совпавший с условием comments._id. Приращение выполняется сервером MongoDB атомарно: приложение не считывает значение с последующей перезаписью. Это исключает потерю приращений при параллельных запросах, но не обеспечивает однократность повторно отправленной операции. Счётчик демонстрационный: уникальность отметки по пользователю не реализована.')

heading('2.6 Проверка работающего приложения и базы данных')
para('Для проверки выполнены новые запросы к работающему серверу и получены новые снимки экрана. Ни один рисунок из старых лабораторных работ не использован. Облачный Atlas и Postman не имитируются: для демонстрации применяются браузер, фактические ответы HTTP API и локальная MongoDB в WSL.')
# Screenshot manifest is produced by the evidence capture script.
manifest = ROOT / 'screens' / 'lab6' / 'manifest.json'
if manifest.exists():
    evidence = json.loads(manifest.read_text(encoding='utf-8'))
    for i, item in enumerate(evidence['figures'], 1):
        figure(item['file'], f'2.{i}', item['title'], item['intro'])
else:
    raise FileNotFoundError('Fresh screenshot manifest is required')
para('Автоматические интеграционные проверки используют отдельную базу с именем, оканчивающимся на _test, и удаляют только собственные тестовые документы. В набор входят регистрация, JWT, роли, CRUD, валидация, операции с комментариями, параллельные приращения, обработка JSON и CORS. Изображения фиксируют конкретный запуск; ожидаемые результаты не выдаются за фактические.')

heading('3 ОТВЕТЫ НА КОНТРОЛЬНЫЕ ВОПРОСЫ', new=True)
guide = (ROOT / 'LAB6.md').read_text(encoding='utf-8')
questions = guide.split('## Ответы на 16 контрольных вопросов', 1)[1].split('## Основа отчёта', 1)[0]
in_code = False
code_lines = []
for line in questions.splitlines():
    if line.startswith('### '):
        heading(line[4:])
    elif line.startswith('```'):
        in_code = not in_code
        if not in_code:
            code('\n'.join(code_lines))
            code_lines = []
    elif in_code:
        code_lines.append(line)
    elif line.strip():
        para(line.replace('`', ''))

heading('ВЫВОДЫ', new=True, center=True)
para('В ходе лабораторной работы освоены подключение MongoDB к Node.js и применение ODM Mongoose для определения схем, валидации и CRUD-операций. Для электронного дневника создана альтернативная документная реализация хранения оценок и пользователей, не заменяющая существующую PostgreSQL-версию.')
para('Встроенный массив комментариев позволил представить связанную информацию одним документом. Операторы $push, $set, $inc и $pull обеспечили изменение вложенных данных без полной перезаписи массива. На практике рассмотрены ObjectId, индексы, уникальность email, сериализация документов и ограничения встраивания.')
para('Работа продемонстрирована на локальной MongoDB в Docker/WSL и через настоящий HTTP API. Проверены создание, чтение, изменение и удаление данных, а также взаимодействие React-клиента с сервером. Полученная реализация показывает преимущества документной модели для небольших агрегатов; для сложных связей и аналитической отчётности реляционная модель остаётся обоснованным выбором.')
para('Код лабораторной работы опубликован в ветке 26: https://github.com/Pavlinuss/electronic-gradebook/tree/26. Снимки отчёта отражают текущее рабочее дерево на дату выполнения проверки, включая локальные доработки после первоначального коммита.')

heading('СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ', new=True, center=True)
for text in [
    '1 MongoDB Manual : Documents [Электронный ресурс]. – Режим доступа : https://www.mongodb.com/docs/manual/core/document/. – Дата доступа : 18.11.2026.',
    '2 Mongoose : Schemas [Электронный ресурс]. – Режим доступа : https://mongoosejs.com/docs/guide.html. – Дата доступа : 18.11.2026.',
    '3 Mongoose : Connections [Электронный ресурс]. – Режим доступа : https://mongoosejs.com/docs/connections.html. – Дата доступа : 18.11.2026.',
    '4 MongoDB Manual : Update Operators [Электронный ресурс]. – Режим доступа : https://www.mongodb.com/docs/manual/reference/operator/update/. – Дата доступа : 18.11.2026.',
]:
    para(text)

# Split every textual run, preserving its existing formatting, and italicize every Latin fragment.
# This includes the title, headings, captions, code and bibliography, not only body paragraphs.
latin = re.compile(r'([A-Za-z][A-Za-z0-9_./:@$%?=&+\-]*)')
for p in doc.paragraphs:
    for run in list(p.runs):
        if not run.text or run._r.xpath('.//w:drawing'):
            continue
        old = run._r
        for part in latin.split(run.text):
            if not part:
                continue
            r = OxmlElement('w:r')
            if old.rPr is not None:
                r.append(deepcopy(old.rPr))
            old.addprevious(r)
            from docx.text.run import Run
            new = Run(r, p)
            new.text = part
            new.font.name = 'Times New Roman'
            new.font.size = Pt(14)
            if re.search('[A-Za-z]', part):
                new.italic = True
        old.getparent().remove(old)

doc.core_properties.title = 'Лабораторная работа №6. Интеграция с MongoDB'
doc.core_properties.author = 'П. Д. Дудников'
doc.core_properties.subject = 'Интернет-технологии и веб-программирование'
doc.save(OUT)
violations = [(i, r.text) for i, p in enumerate(doc.paragraphs) for r in p.runs
              if re.search('[A-Za-z]', r.text) and not r.italic]
assert not violations, violations
assert len(doc.inline_shapes) == len(evidence['figures'])
print(json.dumps({'output': str(OUT), 'paragraphs': len(doc.paragraphs),
                  'figures': len(doc.inline_shapes), 'latin_italic_violations': len(violations)}, ensure_ascii=True))
