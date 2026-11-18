const baseUrl = (import.meta.env?.VITE_API_URL || 'http://localhost:3001').replace(/\/$/, '');
export const TOKEN_KEY = 'gradebook.token';

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.status = status;
  }
}

async function request(path, { token, body, ...options } = {}) {
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError('Сервер недоступен. Проверьте соединение и запуск API.');
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error || `Ошибка сервера: ${response.status}`, response.status);
  return data;
}

export const register = (data, signal) => request('/auth/register', { method: 'POST', body: data, signal });
export const login = (data, signal) => request('/auth/login', { method: 'POST', body: data, signal });
export const fetchProfile = (token, signal) => request('/profile', { token, signal });
export const fetchGrades = (token, signal) => request('/grades', { token, signal });
export const addGrade = (token, body) => request('/grades', { token, method: 'POST', body });
export const updateGrade = (token, id, body) => request(`/grades/${encodeURIComponent(id)}`, { token, method: 'PUT', body });
export const deleteGrade = (token, id) => request(`/grades/${encodeURIComponent(id)}`, { token, method: 'DELETE' });
