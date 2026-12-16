import { useCallback, useEffect, useRef, useState } from 'react';
import { defaultApi, tokenKeyFor } from '../api.js';

export default function Auth({ api = defaultApi, demoAccess, isMongo, children }) {
  const tokenKey = tokenKeyFor(api.baseUrl);
  const [token, setToken] = useState(() => {
    try { return localStorage.getItem(tokenKey) || ''; } catch { return ''; }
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
    api.fetchProfile(token, controller.signal).then((profile) => {
      if (!controller.signal.aborted) setUser(profile);
    }).catch((failure) => {
      if (controller.signal.aborted) return;
      setError(failure.message);
      if (failure.status === 401) {
        try { localStorage.removeItem(tokenKey); } catch {}
        setToken('');
      }
    }).finally(() => { if (!controller.signal.aborted) setChecking(false); });
    return () => controller.abort();
  }, [api, token, tokenKey, revision]);

  async function submit(event) {
    event.preventDefault();
    if (attempt.current) return;
    setBusy(true);
    setError('');
    const controller = new AbortController();
    attempt.current = controller;
    try {
      const credentials = { email, password };
      if (mode === 'register') await api.register(credentials, controller.signal);
      if (controller.signal.aborted) return;
      const result = await api.login(credentials, controller.signal);
      if (controller.signal.aborted) return;
      try { localStorage.setItem(tokenKey, result.token); } catch {}
      setPassword('');
      setToken(result.token);
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message);
    } finally {
      if (attempt.current === controller) attempt.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const logout = useCallback(() => {
    try { localStorage.removeItem(tokenKey); } catch {}
    setUser(null);
    setToken('');
    setChecking(false);
    setError('');
  }, [tokenKey]);

  if (user) return children({ baseUrl: api.baseUrl, token, user, logout });
  return (
    <main className="app-shell auth-shell">
      <section className="panel">
        <p className="eyebrow">{isMongo ? 'Демонстрационный режим MongoDB' : 'Электронный дневник'}</p>
        <h1>{checking ? 'Проверка входа…' : mode === 'login' ? 'Вход в дневник' : 'Регистрация'}</h1>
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
            <button className="button button-primary" disabled={busy}>{busy ? 'Подождите…' : mode === 'login' ? 'Войти' : 'Зарегистрироваться'}</button>
            <button type="button" className="button button-ghost" disabled={busy} onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>{mode === 'login' ? 'Создать аккаунт' : 'Уже есть аккаунт'}</button>
            {mode === 'register' && <p className="form-hint">Новый аккаунт получает доступ только для чтения.</p>}
          </form>
        )}
        {demoAccess && <div className="auth-extra">{demoAccess}</div>}
      </section>
    </main>
  );
}
