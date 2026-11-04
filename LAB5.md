# Лабораторная работа 5 — Взаимодействие React с сервером

**Цель:** подключить React-дневник к собственному REST API (ЛР1-3), реализовать аутентификацию JWT, полный CRUD с оптимистичным обновлением и откатом ошибок, отмену запросов при размонтировании.

**Дополнительное улучшение:** отмена GET-запроса при размонтировании компонента через `AbortController`, автоматический выход при 401.

---

## Реализация

### API-сервис (client/src/api.js)
Единое окно для всех запросов. Каждая функция принимает AbortSignal, берёт JWT из localStorage и возвращает JSON или пробрасывает ошибку. При статусе 401 очищает токен, чтобы вызывающий код смог перенаправить на вход.

### Аутентификация (client/src/components/Auth.jsx)
Компонент-оболочка: если токен в localStorage существует, загружает профиль, передаёт пользователя и `logout` детям, иначе показывает форму входа/регистрации.

### Серверный хук (client/src/hooks/useServerGrades.js)
```js
export function useServerGrades(token, logout) {
  const [grades, setGrades] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);

  // Загрузка с отменой при размонтировании
  useEffect(() => {
    const controller = new AbortController();
    fetchAllGrades(token, controller.signal)
      .then(setGrades).then(() => setLoaded(true))
      .catch((err) => {
        if (err.name === 'AbortError') return; // игнорируем отмену
        if (err.message === 'Unauthorized') return logout();
        setError(err.message);
      });
    return () => controller.abort();
  }, [token, logout]);

  // Оптимистичный CRUD
  async function mutate(action, data, id) {
    const snapshot = [...grades];
    try {
      // 1. Немедленное изменение UI
      if (action === 'add') {
        const tempId = `pending-${Date.now()}`;
        setGrades((prev) => [{ ...data, id: tempId }, ...prev]);
        const created = await createGrade(data, token);
        setGrades((prev) => prev.map((g) => g.id === tempId ? created : g));
      } else if (action === 'update') {
        setGrades((prev) => prev.map((g) => g.id === id ? { ...g, ...data } : g));
        await updateGrade(id, data, token);
      } else {
        setGrades((prev) => prev.filter((g) => g.id !== id));
        await deleteGrade(id, token);
      }
    } catch (err) {
      // 2. Откат при ошибке
      setGrades(snapshot);
      setError(`Ошибка ${action}: ${err.message}. Изменение отменено`);
    }
  }

  return { grades, loaded, pending, error, mutate, retry: () => location.reload() };
}
```

### Главный компонент (client/src/components/GradeApp.jsx)
Подписывается на хук, передаёт данные в фильтры, таблицу и форму. Блокирует кнопки добавления/изменения/удаления для обычных пользователей, проверяя `user.role`.

---

## Тестирование

### Автоматические тесты (client/test/server.test.jsx)
5 сценариев с Vitest + @testing-library/react + mocked fetch:
- Загрузка с JWT и отмена при размонтировании
- Оптимистичное добавление, замена временного ID, откат POST/PUT/DELETE ошибок
- Обработка сетевых ошибок, retry, выход при 401
- Игнорирование запоздалых результатов после отмены
- Вход, сохранение токена, загрузка профиля, выход

```
npm run test:ui
```

### Ручное тестирование
1. Запустить сервер (`npm run dev` в корне) и клиент (`npm run dev` в `client/`)
2. Зарегистрироваться на http://localhost:5173
3. Войти (роль `user`) — должна появиться таблица оценок, кнопки редактирования неактивны
4. Остановить сервер, попробовать добавить оценку — должна появиться ошибка и откат
5. Запустить сервер снова, добавить администратора:
   ```bash
   npm run admin -- user@example.com
   ```
6. Перезайти — кнопки активны, можно добавлять/редактировать/удалять оценки

---

## Ответы на контрольные вопросы

1. **Разница fetch/axios:** fetch встроен, возвращает Response, требует ручной проверки `response.ok`. axios автоматически бросает ошибку при статусе ≥400, имеет встроенные interceptors. Минус axios — дополнительная зависимость.

2. **Состояние загрузки:** `useState(false)` → `setLoading(true)` перед запросом → `setLoading(false)` в блоке `finally`. В UI: `{loading && <Spinner />}`.

3. **Оптимистичное обновление:** сразу изменить локальный массив, отправить запрос, при ошибке откатить массив к снимку, показать уведомление.

4. **Ошибка 500:** проверить `!response.ok`, прочитать `response.json()`, установить `setError(data.error || 'Server error')`, показать в UI.

5. **AbortController:** создать в useEffect, передать `signal` в fetch, вызвать `abort()` в cleanup-функции. Предотвращает состояние гонки при быстром переключении компонентов.

6. **POST с JSON (fetch):** `fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization }, body: JSON.stringify(data) })`; **(axios):** `axios.post(url, data, { headers: { Authorization } })` — заголовок JSON автоматически.

7. **Ошибка сети:** fetch бросает `TypeError`, axios — `AxiosError` с `error.request && !error.response`. Проверка: `if (error.message.includes('Failed to fetch')) ...`

8. **Повтор запроса (псевдокод):**
   ```js
   async function fetchWithRetry(fn, retries = 3) {
     for (let i = 0; i < retries; i++) {
       try { return await fn(); }
       catch (err) { if (i === retries - 1) throw err; await sleep(1000 * 2**i); }
     }
   }
   ```

9. **Authorization в axios interceptors:**
   ```js
   api.interceptors.request.use((config) => {
     const token = localStorage.getItem('token');
     if (token) config.headers.Authorization = `Bearer ${token}`;
     return config;
   });
   ```

10. **Debounce для поиска:** задержка вызова функции до окончания ввода. `useEffect` с таймером на изменение поискового текста.

11. **Отмена запроса:** `const controller = new AbortController(); fetch(url, { signal: controller.signal }); return () => controller.abort();` в useEffect.

12. **Имитация задержки:** `setTimeout(() => resolve(data), 2000)` в mock-функции или middleware `app.use((req, res, next) => setTimeout(next, 2000))`.

13. **Infinite scroll:** `onScroll` → если `scrollTop + clientHeight >= scrollHeight - 100` и нет загрузки → `fetchMore(page + 1)`.

14. **Откат при оптимистичном обновлении:** сохранить снимок массива перед изменением, в `catch` восстановить `setState(snapshot)`.

15. **Заголовки для FormData:** `Content-Type: multipart/form-data` устанавливается браузером автоматически, вручную не указывать. В axios: `axios.post(url, formData)`.

16. **Индикатор при фоновом запросе:** `useState(false)` → `setPending(true)` перед запросом → `setPending(false)` после → `{pending && <Spinner />}` или disabled на кнопках.

---

## Инструкция по запуску

1. Настроить базу: добавить `DATABASE_URL` в `.env` (корень проекта), запустить миграции и seed:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```

2. Запустить сервер (порт 3000):
   ```bash
   npm run dev
   ```

3. Запустить клиент (порт 5173):
   ```bash
   cd client
   npm run dev
   ```

4. Открыть http://localhost:5173, зарегистрироваться, войти (роль `user` по умолчанию).

5. Назначить администратора:
   ```bash
   npm run admin -- test@example.com
   ```

6. Перезайти — кнопки редактирования активны.

---

## Структура проекта

```
client/
├─ src/
│  ├─ api.js                      # Единый API-клиент с обработкой 401
│  ├─ components/
│  │  ├─ Auth.jsx                 # Вход, регистрация, проверка токена
│  │  ├─ GradeApp.jsx             # Главный компонент дневника
│  │  ├─ GradeTable.jsx           # Таблица оценок с ролевыми правами
│  │  ├─ GradeForm.jsx            # Форма добавления/редактирования
│  │  ├─ GradeFilters.jsx         # Фильтр по ученику/предмету
│  │  └─ Stats.jsx                # Статистика средних баллов
│  ├─ hooks/
│  │  └─ useServerGrades.js       # CRUD с оптимистичным обновлением
│  └─ main.jsx                    # Точка входа с Auth-оболочкой
├─ test/
│  └─ server.test.jsx             # 5 сценариев интеграции
└─ package.json
```

---

## Критерии выполнения

- ✅ GET с отображением загрузки и ошибки
- ✅ POST с оптимистичным обновлением и заменой временного ID
- ✅ DELETE с немедленным удалением из UI и откатом
- ✅ PUT с предварительным изменением и откатом
- ✅ Дополнительное улучшение: отмена запроса при размонтировании через AbortController
- ✅ Автоматические тесты покрывают все состояния
- ✅ Работа с JWT, автоматический выход при 401

---

## Команды для работы

```bash
# Сервер
npm run dev                      # Запуск с nodemon
npm test                         # Тесты API

# Клиент
cd client
npm run dev                      # Запуск dev-сервера
npm run test:ui                  # Тесты интеграции с React
npm run build                    # Сборка для production

# Администрирование
npm run admin -- user@example.com # Назначить роль admin
```

---

**Примечание:** интерфейс ЛР4 (фильтры, статистика, семестры) сохранён, переведён на серверное хранилище. Старый хук `usePersistentGrades` и seed-данные оставлены для сравнения, но не используются в главном компоненте.
