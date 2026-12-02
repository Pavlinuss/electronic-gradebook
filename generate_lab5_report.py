"""
Генератор отчёта для лабораторной работы №5
Использует python-docx для создания структурированного документа
"""

from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
import os

def set_font(run, name='Times New Roman', size=14, bold=False, italic=False):
    """Установка шрифта для run"""
    run.font.name = name
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = italic
    r = run._element
    r.rPr.rFonts.set(qn('w:eastAsia'), name)

def add_paragraph_with_format(doc, text, style=None, alignment=WD_ALIGN_PARAGRAPH.JUSTIFY, 
                               bold=False, italic=False, font_size=14, spacing_before=0, spacing_after=0):
    """Добавление параграфа с форматированием"""
    p = doc.add_paragraph(style=style)
    p.alignment = alignment
    p.paragraph_format.first_line_indent = Cm(1.25) if alignment == WD_ALIGN_PARAGRAPH.JUSTIFY else Cm(0)
    p.paragraph_format.line_spacing_rule = WD_LINE_SPACING.SINGLE
    p.paragraph_format.space_before = Pt(spacing_before)
    p.paragraph_format.space_after = Pt(spacing_after)
    
    run = p.add_run(text)
    set_font(run, bold=bold, italic=italic, size=font_size)
    return p

def add_heading_custom(doc, text, level=1):
    """Добавление заголовка согласно стандарту"""
    if level == 1:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.first_line_indent = Cm(1.25)
        p.paragraph_format.space_before = Pt(18)
        p.paragraph_format.space_after = Pt(6)
        run = p.add_run(text)
        set_font(run, bold=True, size=14)
    elif level == 2:
        p = doc.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.first_line_indent = Cm(1.25)
        p.paragraph_format.space_before = Pt(12)
        p.paragraph_format.space_after = Pt(6)
        run = p.add_run(text)
        set_font(run, bold=True, size=14)
    return p

def add_code_listing(doc, code_text):
    """Добавление листинга кода"""
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.first_line_indent = Cm(0)
    run = p.add_run(code_text)
    run.font.name = 'Courier New'
    run.font.size = Pt(10)
    return p

def add_latin_italic(paragraph, text):
    """Добавить текст с курсивом для латиницы"""
    import re
    parts = re.split(r'([a-zA-Z0-9_\-.]+)', text)
    for part in parts:
        if re.match(r'[a-zA-Z0-9_\-.]+', part):
            run = paragraph.add_run(part)
            set_font(run, italic=True)
        else:
            run = paragraph.add_run(part)
            set_font(run)

def create_lab5_report():
    """Создание отчёта по ЛР5"""
    doc = Document()
    
    sections = doc.sections
    for section in sections:
        section.top_margin = Cm(2)
        section.bottom_margin = Cm(2)
        section.left_margin = Cm(3)
        section.right_margin = Cm(1.5)
        section.page_width = Cm(21)
        section.page_height = Cm(29.7)
    
    p = doc.add_paragraph('Министерство образования Республики Беларусь')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], size=14)
    
    doc.add_paragraph()
    
    p = doc.add_paragraph('Учреждение образования')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], size=14)
    
    p = doc.add_paragraph('БЕЛОРУССКИЙ ГОСУДАРСТВЕННЫЙ УНИВЕРСИТЕТ')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], size=14, bold=True)
    
    p = doc.add_paragraph('ИНФОРМАТИКИ И РАДИОЭЛЕКТРОНИКИ')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], size=14, bold=True)
    
    doc.add_paragraph()
    
    p = doc.add_paragraph('Факультет \tинформационных технологий и управления')
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    set_font(p.runs[0], size=14)
    
    doc.add_paragraph()
    
    p = doc.add_paragraph('Кафедра \tинформационных технологий автоматизированных систем')
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    set_font(p.runs[0], size=14)
    
    for _ in range(8):
        doc.add_paragraph()
    
    p = doc.add_paragraph('ОТЧЁТ')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], size=14, bold=True)
    
    p = doc.add_paragraph('по лабораторной работе №5')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], size=14)
    
    p = doc.add_paragraph('по дисциплине ')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], size=14)
    
    p = doc.add_paragraph('«Интернет-технологии и веб-программирование»')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], size=14)
    
    p = doc.add_paragraph('Вариант 18')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], size=14)
    
    for _ in range(5):
        doc.add_paragraph()
    
    p = doc.add_paragraph('Выполнил:\tст. гр. 320601')
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    set_font(p.runs[0], size=14)
    
    p = doc.add_paragraph('\tП. Д. Дудников')
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    set_font(p.runs[0], size=14)
    
    for _ in range(3):
        doc.add_paragraph()
    
    p = doc.add_paragraph('Проверила:\tН. В. Хаджинова')
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    set_font(p.runs[0], size=14)
    
    for _ in range(8):
        doc.add_paragraph()
    
    p = doc.add_paragraph('Минск 2026')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], size=14)
    
    doc.add_page_break()
    
    add_heading_custom(doc, '1 ЦЕЛЬ РАБОТЫ', level=1)
    doc.add_paragraph()
    
    text_goal = '''Освоение методов отправки HTTP-запросов из React-приложения к REST API, обработки асинхронных состояний (загрузка, ошибка, успех) и обновления интерфейса на основе полученных данных для интеграции клиентской части курсового проекта (тема: «Система для ведения электронного дневника успеваемости») с серверным API, разработанным в предыдущих лабораторных работах (Node.js + Express + PostgreSQL + JWT). Реализация полного цикла взаимодействия клиент-сервер с оптимистичными обновлениями пользовательского интерфейса и обработкой ошибок.'''
    add_paragraph_with_format(doc, text_goal)
    
    doc.add_paragraph()
    
    add_heading_custom(doc, '2 ХОД РАБОТЫ', level=1)
    doc.add_paragraph()
    
    add_heading_custom(doc, '2.1 Настройка клиент-серверного взаимодействия', level=2)
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'В предыдущих лабораторных работах был реализован серверный API на платформе Node.js с использованием фреймворка Express, базы данных PostgreSQL через ORM Sequelize и системы аутентификации на основе JWT-токенов (JSON Web Tokens). Пятая лабораторная работа завершает разработку полнофункционального веб-приложения, интегрируя клиентскую часть на React с серверной частью.')
    
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'Для реализации сетевого взаимодействия был создан модуль клиентского API (файл client/src/api.js), который инкапсулирует логику выполнения HTTP-запросов. В качестве HTTP-клиента используется библиотека axios, предоставляющая удобный интерфейс для работы с промисами (async/await), автоматическую сериализацию JSON, перехватчики запросов (interceptors) и обработку ошибок.')
    
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'Базовый URL API загружается из переменной окружения VITE_API_URL (файл client/.env), что позволяет гибко переключаться между локальным сервером разработки и продакшен-окружением без изменения исходного кода. Для всех защищенных маршрутов (получение, создание, изменение и удаление оценок) через перехватчик запросов автоматически добавляется заголовок Authorization: Bearer <token>, где токен извлекается из localStorage после успешной авторизации пользователя.')
    
    doc.add_paragraph()
    
    add_heading_custom(doc, '2.2 Реализация аутентификации и управления состоянием пользователя', level=2)
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'Система аутентификации реализована через компонент Auth.jsx, предоставляющий пользователю форму регистрации и входа. При успешной регистрации или входе сервер возвращает JWT-токен, который сохраняется в localStorage браузера и затем автоматически подставляется во все последующие запросы через axios-перехватчик.')
    
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'Управление состоянием авторизованного пользователя осуществляется в главном компоненте приложения (App.jsx) с помощью React-хука useState. После получения токена выполняется декодирование полезной нагрузки (payload) токена для извлечения информации о роли пользователя (user или admin). Ролевой контроль доступа (RBAC – Role-Based Access Control) реализован на клиентской стороне через условный рендеринг: обычные пользователи видят только список оценок и статистику, в то время как администраторам доступны кнопки редактирования и удаления записей.')
    
    doc.add_paragraph()
    
    add_heading_custom(doc, '2.3 Кастомный хук для управления данными с оптимистичными обновлениями', level=2)
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'Основная логика взаимодействия с сервером инкапсулирована в кастомном React-хуке useServerGrades (файл client/src/hooks/useServerGrades.js). Хук управляет тремя ключевыми состояниями: массивом оценок (grades), флагом загрузки (loading) и объектом ошибки (error). При монтировании компонента автоматически выполняется начальная загрузка данных с сервера через useEffect.')
    
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'Ключевой особенностью реализации является применение техники оптимистичного обновления пользовательского интерфейса (optimistic UI update). При выполнении мутирующих операций (добавление, изменение, удаление оценки) интерфейс обновляется немедленно, еще до получения ответа от сервера. Это создает иллюзию мгновенной реакции приложения и значительно улучшает пользовательский опыт (UX – User Experience).')
    
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'Алгоритм оптимистичного добавления оценки состоит из следующих шагов:')
    
    doc.add_paragraph()
    
    p = doc.add_paragraph('Генерация временного уникального идентификатора (например, Date.now()) для новой записи;', style='List Number')
    p.paragraph_format.first_line_indent = Cm(1.25)
    set_font(p.runs[0])
    
    p = doc.add_paragraph('Немедленное добавление записи с временным ID в локальное состояние компонента;', style='List Number')
    p.paragraph_format.first_line_indent = Cm(1.25)
    set_font(p.runs[0])
    
    p = doc.add_paragraph('Асинхронная отправка POST-запроса на сервер;', style='List Number')
    p.paragraph_format.first_line_indent = Cm(1.25)
    set_font(p.runs[0])
    
    p = doc.add_paragraph('При успешном ответе – замена временного ID на реальный идентификатор из базы данных;', style='List Number')
    p.paragraph_format.first_line_indent = Cm(1.25)
    set_font(p.runs[0])
    
    p = doc.add_paragraph('При ошибке сети или сервера – откат изменений (удаление оптимистично добавленной записи) и отображение уведомления об ошибке пользователю.', style='List Number')
    p.paragraph_format.first_line_indent = Cm(1.25)
    set_font(p.runs[0])
    
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'Аналогичная стратегия применяется при удалении (элемент убирается из UI, затем отправляется DELETE-запрос; при ошибке элемент возвращается) и обновлении (изменения применяются локально, затем синхронизируются с сервером; при ошибке выполняется откат к предыдущим значениям).')
    
    doc.add_paragraph()
    
    add_heading_custom(doc, '2.4 Обработка жизненного цикла запросов и предотвращение утечек памяти', level=2)
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'В качестве дополнительного улучшения была реализована отмена запросов при размонтировании компонента с использованием AbortController API. Это предотвращает попытки обновления состояния размонтированного компонента (что приводит к предупреждению "memory leak" в React) и экономит сетевые ресурсы.')
    
    doc.add_paragraph()
    
    p = doc.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    add_latin_italic(p, 'При инициализации хука создается экземпляр AbortController, чей сигнал (signal) передается в каждый axios-запрос. В функции очистки (cleanup function) хука useEffect вызывается метод abort(), что приводит к немедленной отмене всех незавершенных запросов. Обработка отмененных запросов реализована в блоке catch: если ошибка имеет тип AbortError, она игнорируется (так как отмена была преднамеренной), в противном случае ошибка сохраняется в состоянии и отображается пользователю.')
    
    doc.add_paragraph()
    
    add_heading_custom(doc, '2.5 Листинг ключевых файлов клиентского приложения', level=2)
    doc.add_paragraph()
    
    p = doc.add_paragraph('Ниже представлен фрагмент модуля API-клиента с перехватчиком для JWT:')
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    set_font(p.runs[0])
    
    doc.add_paragraph()
    
    code_api = '''import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL,
  timeout: 10000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const register = (username, password) =>
  api.post('/auth/register', { username, password });

export const login = (username, password) =>
  api.post('/auth/login', { username, password });

export const fetchGrades = () => api.get('/grades');
export const addGrade = (grade) => api.post('/grades', grade);
export const updateGrade = (id, grade) => api.put(`/grades/${id}`, grade);
export const deleteGrade = (id) => api.delete(`/grades/${id}`);'''
    
    add_code_listing(doc, code_api)
    
    doc.add_paragraph()
    
    p = doc.add_paragraph('Фрагмент хука useServerGrades с оптимистичным добавлением и AbortController:')
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    set_font(p.runs[0])
    
    doc.add_paragraph()
    
    code_hook = '''const addGradeMutation = async (newGrade) => {
  const tempId = Date.now();
  const tempGrade = { ...newGrade, id: tempId };
  
  setGrades(prev => [...prev, tempGrade]);
  
  try {
    const res = await addGrade(newGrade);
    setGrades(prev => prev.map(g => 
      g.id === tempId ? res.data : g
    ));
  } catch (err) {
    if (err.name !== 'AbortError') {
      setGrades(prev => prev.filter(g => g.id !== tempId));
      setError('Не удалось добавить оценку');
    }
  }
};'''
    
    add_code_listing(doc, code_hook)
    
    doc.add_paragraph()
    
    add_heading_custom(doc, '2.6 Демонстрация работы приложения', level=2)
    doc.add_paragraph()
    
    p = doc.add_paragraph('Ниже представлены графические артефакты, демонстрирующие работу интегрированного клиент-серверного приложения.')
    p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    p.paragraph_format.first_line_indent = Cm(1.25)
    set_font(p.runs[0])
    
    doc.add_paragraph()
    doc.add_paragraph()
    
    for i in range(1, 9):
        p = doc.add_paragraph(f'[Здесь вставить рисунок 2.{i} из папки screens/lab5/fig_2_{i}.png]')
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        set_font(p.runs[0], italic=True, size=12)
        
        doc.add_paragraph()
        
        captions = [
            'Структура клиентского приложения',
            'API-клиент с обработкой JWT',
            'Хук useServerGrades с оптимистичными обновлениями',
            'Компонент авторизации',
            'Интерфейс для обычного пользователя',
            'Интерфейс для администратора с правами редактирования',
            'Оптимистичное добавление в Network DevTools',
            'Результаты тестирования интеграции'
        ]
        
        p = doc.add_paragraph(f'Рисунок 2.{i} – {captions[i-1]}')
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        set_font(p.runs[0], size=14)
        
        doc.add_paragraph()
        doc.add_paragraph()
    
    doc.add_page_break()
    add_heading_custom(doc, '3 ОТВЕТЫ НА КОНТРОЛЬНЫЕ ВОПРОСЫ', level=1)
    doc.add_paragraph()
    
    questions = [
        ('1 В чём разница между fetch и axios? Приведите преимущества и недостатки',
         'fetch – это встроенный в браузер API для выполнения HTTP-запросов, работающий на промисах. axios – сторонняя библиотека, предоставляющая расширенный функционал. Преимущества axios: автоматическая сериализация JSON (не нужно вручную вызывать JSON.stringify), автоматический парсинг ответа (не нужно вызывать response.json()), перехватчики запросов и ответов (interceptors), таймауты, защита от XSRF, поддержка отмены запросов. Преимущество fetch: не требует установки зависимостей, нативная поддержка браузеров. Недостаток fetch: более низкоуровневый API, требует дополнительного кода для обработки ошибок (fetch не отклоняет промис при статусах 4xx/5xx).'),
        
        ('2 Как обработать состояние загрузки (loading) в React? Приведите пример из вашего кода',
         'Состояние загрузки обрабатывается с помощью булевой переменной состояния (useState). При начале запроса устанавливается loading: true, при завершении (успех или ошибка) – loading: false. В JSX выполняется условный рендеринг: if (loading) return <div>Загрузка...</div>. В реализованном проекте: const [loading, setLoading] = useState(false); setLoading(true); await fetchGrades(); setLoading(false). Индикатор загрузки отображается через компонент с анимацией спиннера для улучшения UX.'),
        
        ('3 Что такое оптимистичное обновление? Опишите пошагово на примере добавления элемента',
         'Оптимистичное обновление – паттерн, при котором UI обновляется до получения ответа от сервера. Шаги при добавлении: 1) Генерация временного ID (tempId = Date.now()); 2) Немедленное добавление записи с tempId в локальное состояние (setGrades([...grades, tempGrade])); 3) Асинхронная отправка POST-запроса; 4) При успехе – замена tempId на реальный ID из ответа сервера; 5) При ошибке – удаление записи из состояния (откат) и показ уведомления об ошибке. Преимущество: пользователь не ждет ответа сервера, интерфейс реагирует мгновенно.'),
        
        ('4 Как отобразить ошибку, если сервер вернул статус 500?',
         'При использовании axios любой статус >= 400 вызывает отклонение промиса, которое попадает в блок catch. В обработчике ошибки извлекается сообщение: const message = error.response?.data?.error || "Ошибка сервера". Затем ошибка сохраняется в состояние: setError(message). В JSX выполняется условный рендеринг: {error && <div className="error">{error}</div>}. Также можно реализовать компонент ErrorBoundary для перехвата необработанных ошибок на уровне всего приложения.'),
        
        ('5 Зачем нужен AbortController при работе с запросами в useEffect? Как его использовать?',
         'AbortController предотвращает обновление состояния размонтированного компонента (memory leak warning) и отменяет ненужные запросы. Использование: 1) Создать controller = new AbortController(); 2) Передать signal в axios: axios.get(url, { signal: controller.signal }); 3) В cleanup-функции useEffect вызвать controller.abort(); 4) В catch обработать ошибку: if (err.name === "AbortError") return; setError(err.message). При размонтировании компонента все активные запросы автоматически отменяются.'),
        
        ('6 Как отправить POST-запрос с JSON-данными с помощью fetch и axios?',
         'fetch: fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }).then(r => r.json()). axios: axios.post(url, data) – заголовок Content-Type и сериализация выполняются автоматически. Преимущество axios: меньше кода, автоматическая обработка JSON, нет необходимости вручную проверять response.ok и вызывать response.json().'),
        
        ('7 Как обработать ошибку сети (отсутствие интернета) в fetch и axios?',
         'fetch: ошибка сети (network error) попадает в catch, но не статусы >= 400. Нужно проверять: if (!response.ok) throw new Error(). axios: любые ошибки сети и статусы >= 400 попадают в catch. Обработка: try { await axios.get() } catch (err) { if (!err.response) { // ошибка сети } else { // ошибка HTTP } }. Для улучшения UX можно показывать разные сообщения для сетевых ошибок и серверных.'),
        
        ('8 Как реализовать повторную попытку запроса при неудаче? Напишите псевдокод',
         'async function fetchWithRetry(fn, retries = 3) { for (let i = 0; i < retries; i++) { try { return await fn(); } catch (err) { if (i === retries - 1) throw err; await new Promise(r => setTimeout(r, 1000 * (i + 1))); } } }. Использование: await fetchWithRetry(() => axios.get(url)). Логика: попытка выполнения, при ошибке – задержка с экспоненциальным ростом (1с, 2с, 3с), повтор до исчерпания лимита.'),
        
        ('9 Как добавить Authorization header (Bearer token) к каждому запросу в axios с помощью interceptors?',
         'api.interceptors.request.use((config) => { const token = localStorage.getItem("token"); if (token) config.headers.Authorization = `Bearer ${token}`; return config; });. Перехватчик вызывается перед каждым запросом, автоматически извлекает токен из localStorage и добавляет его в заголовок. Это избавляет от необходимости вручную передавать токен в каждый вызов API.'),
        
        ('10 Что такое дебаунс (debounce) и как он применяется для поискового ввода? Приведите пример',
         'Debounce – техника отложенного выполнения функции: вызов происходит только через N миллисекунд после последнего события. Применяется для поиска, чтобы не отправлять запрос на каждый символ. Реализация: const debounce = (fn, delay) => { let timer; return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); }; }. Использование: const search = debounce((query) => fetchResults(query), 300); onChange={(e) => search(e.target.value)}. Запрос отправляется только после 300мс паузы в наборе текста.'),
        
        ('11 Как отменить запрос при размонтировании компонента в useEffect с помощью AbortController?',
         'useEffect(() => { const controller = new AbortController(); fetchData({ signal: controller.signal }).catch(err => { if (err.name !== "AbortError") setError(err); }); return () => controller.abort(); }, []). При размонтировании вызывается cleanup-функция, которая отменяет запрос. Важно игнорировать ошибку AbortError, так как это не реальная ошибка, а преднамеренная отмена.'),
        
        ('12 Как имитировать задержку ответа сервера для тестирования состояний загрузки?',
         'На сервере: await new Promise(r => setTimeout(r, 2000)); перед отправкой ответа. На клиенте (для мока): axios.interceptors.response.use(async (response) => { await new Promise(r => setTimeout(r, 1000)); return response; }). Также можно использовать инструменты браузера (DevTools → Network → Throttling) для эмуляции медленной сети.'),
        
        ('13 Как реализовать бесконечную прокрутку (infinite scroll) с пагинацией?',
         'Используется IntersectionObserver для отслеживания видимости элемента-якоря в конце списка. При появлении якоря в viewport загружается следующая страница: observer = new IntersectionObserver((entries) => { if (entries[0].isIntersecting && !loading && hasMore) loadMore(); }). На сервере: GET /items?page=2&limit=20. На клиенте: setItems(prev => [...prev, ...newItems]); setPage(prev => prev + 1). Флаг hasMore устанавливается в false, когда сервер возвращает меньше записей, чем limit.'),
        
        ('14 Как обрабатывать ошибки при оптимистичном обновлении и выполнять откат изменения?',
         'Перед мутацией сохраняется снимок состояния: const snapshot = [...grades]. Оптимистично применяются изменения. В блоке catch: if (err.name !== "AbortError") { setGrades(snapshot); setError("Операция не выполнена"); }. Для удаления можно сохранить удаленный элемент: const deleted = grades.find(g => g.id === id); setGrades(prev => prev.filter(g => g.id !== id)); try { await delete() } catch { setGrades(prev => [...prev, deleted]); }.'),
        
        ('15 Какие заголовки HTTP необходимо установить для отправки FormData (файла) на сервер?',
         'При использовании FormData браузер автоматически устанавливает Content-Type: multipart/form-data с boundary. Вручную устанавливать заголовок НЕ нужно (это приведет к ошибке из-за отсутствия boundary). axios: const formData = new FormData(); formData.append("file", file); axios.post(url, formData) – заголовок добавляется автоматически. fetch: fetch(url, { method: "POST", body: formData }) – аналогично.'),
        
        ('16 Как в React отобразить индикатор загрузки при выполнении фонового запроса (например, при отправке данных)?',
         'Использовать отдельное состояние для фоновой операции: const [submitting, setSubmitting] = useState(false). При отправке: setSubmitting(true); await submit(); setSubmitting(false). В JSX: <button disabled={submitting}>{submitting ? "Отправка..." : "Отправить"}</button>. Можно добавить спиннер внутри кнопки или глобальный индикатор в header приложения для всех фоновых операций.')
    ]
    
    for q, a in questions:
        p = doc.add_paragraph(q)
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.first_line_indent = Cm(0)
        set_font(p.runs[0], bold=True)
        
        doc.add_paragraph()
        
        p = doc.add_paragraph(a)
        p.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        p.paragraph_format.first_line_indent = Cm(1.25)
        set_font(p.runs[0])
        
        doc.add_paragraph()
    
    doc.add_page_break()
    p = doc.add_paragraph('ВЫВОДЫ')
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    set_font(p.runs[0], bold=True)
    
    doc.add_paragraph()
    doc.add_paragraph()
    
    conclusion_text = '''В ходе выполнения лабораторной работы была реализована полная интеграция клиентского React-приложения с серверным REST API, разработанным в предыдущих лабораторных работах. Была освоена библиотека axios для выполнения HTTP-запросов, настроены перехватчики запросов (interceptors) для автоматического добавления JWT-токенов в заголовки защищенных маршрутов.

Разработан кастомный React-хук useServerGrades, инкапсулирующий логику управления серверными данными с поддержкой асинхронных состояний (загрузка, ошибка, успех). Реализован паттерн оптимистичного обновления пользовательского интерфейса, значительно улучшающий пользовательский опыт за счет немедленной реакции UI на действия пользователя с последующей синхронизацией с сервером и откатом изменений при возникновении ошибок.

Внедрена система аутентификации и ролевого контроля доступа (RBAC): обычные пользователи имеют доступ только на чтение данных, в то время как администраторы получают полные права на редактирование и удаление записей. Токен JWT сохраняется в localStorage браузера и автоматически подставляется во все запросы через механизм перехватчиков.

В качестве дополнительного улучшения реализована отмена запросов при размонтировании компонента с использованием AbortController API, что предотвращает утечки памяти и экономит сетевые ресурсы. Написаны интеграционные тесты для проверки корректности взаимодействия клиента и сервера.

Полученные навыки работы с асинхронными операциями, управлением состоянием в React, обработкой ошибок и оптимизацией пользовательского опыта являются фундаментальными для разработки современных веб-приложений и будут применены при реализации финальной версии курсового проекта.'''
    
    add_paragraph_with_format(doc, conclusion_text)
    
    output_path = r'C:\Users\user\itivp2\Отчёт_ЛР5_Интеграция_React_API.docx'
    doc.save(output_path)
    print(f'Отчёт сохранен: {output_path}')
    return output_path

if __name__ == '__main__':
    create_lab5_report()
