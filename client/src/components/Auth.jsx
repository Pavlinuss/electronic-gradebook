import { useEffect, useRef, useState } from 'react';
import { fetchProfile, login, register, TOKEN_KEY } from '../api.js';

export default function Auth({ children }) {
  const [token, setToken] = useState(() => {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; }
  });
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(Boolean(token));
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const attempt = useRef(null);

  useEffect(() => () => attempt.current?.abort(), []);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setChecking(true);
    setError('');
    fetchProfile(token, controller.signal).then((profile) => {
      if (!controller.signal.aborted) setUser(profile);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      setError(failure.message);
      if (failure.status === 401) {
        try { localStorage.removeItem(TOKEN_KEY); } catch { /* Storage may be disabled. */ }
        setToken('');
      }
    }).finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [token, revision]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    const controller = new AbortController();
    attempt.current = controller;
    try {
      const credentials = { email, password };
      if (mode === 'register') await register(credentials, controller.signal);
      const result = await login(credentials, controller.signal);
      if (controller.signal.aborted) return;
      localStorage.setItem(TOKEN_KEY, result.token);
      setPassword('');
      setToken(result.token);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally { if (!controller.signal.aborted) setBusy(false); }
  }

  function logout() {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* Session is still cleared in memory. */ }
    setUser(null);
    setToken('');
    setChecking(false);
    setError('');
  }

  if (user) return children({ token, user, logout });
  return (
    <main className="app-shell auth-shell">
      <section className="panel">
        <p className="eyebrow">Электронный дневник · REST API</p>
        <h1>{checking ? 'Проверка сессии…' : mode === 'login' ? 'Вход в дневник' : 'Регистрация'}</h1>
        {error && <p className="message error-message" role="alert">{error}</p>}
        {token ? (
          <div className="form-actions">
            <button className="button button-primary" disabled={checking} onClick={() => setRevision((value) => value + 1)}>Повторить</button>
            <button className="button button-ghost" onClick={logout}>Выйти</button>
          </div>
        ) : (
          <form onSubmit={submit} className="auth-form">
            <label className="field">Email<input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label className="field">Пароль<input type="password" required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <button className="button button-primary" disabled={busy}>{busy ? 'Запрос к серверу…' : mode === 'login' ? 'Войти' : 'Зарегистрироваться'}</button>
            <button type="button" className="button button-ghost" disabled={busy} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>{mode === 'login' ? 'Создать аккаунт' : 'Уже есть аккаунт'}</button>
            <p className="form-hint">Новый аккаунт получает роль user (просмотр). Роль admin назначается локальной командой на сервере.</p>
          </form>
        )}
      </section>
    </main>
  );
}
