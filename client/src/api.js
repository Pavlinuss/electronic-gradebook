const dockerProxy = import.meta.env?.VITE_DOCKER_PROXY === 'true';
const configuredUrl = dockerProxy ? undefined : import.meta.env?.VITE_API_URL?.trim()?.replace(/\/+$/, '');
export const apiTargets = [
  { label: 'PostgreSQL', baseUrl: dockerProxy ? '/api' : 'http://localhost:3000' },
  { label: 'MongoDB', baseUrl: dockerProxy ? '/api/mongo' : 'http://localhost:3001' },
];
if (configuredUrl && !apiTargets.some(({ baseUrl }) => baseUrl === configuredUrl)) {
  apiTargets.push({ label: 'Пользовательский API', baseUrl: configuredUrl });
}
export const [postgresTarget, mongoTarget] = apiTargets;
export const initialApiUrl = configuredUrl || postgresTarget.baseUrl;

export const tokenKeyFor = (baseUrl) => `gradebook.token:${baseUrl}`;
export const TOKEN_KEY = tokenKeyFor(initialApiUrl);

export function socketTargetFor(baseUrl) {
  if (!dockerProxy) return [baseUrl, {}];
  return [undefined, { path: baseUrl === '/api/mongo' ? '/mongo/socket.io/' : '/socket.io/' }];
}

export class ApiError extends Error {
  constructor(message, status = 0, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(baseUrl, path, { token, body, ...options } = {}) {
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
    throw new ApiError('Сервер недоступен. Проверьте соединение и попробуйте снова.');
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(data?.error || `Ошибка сервера: ${response.status}`, response.status, data?.code);
  return data;
}

export function createApi(baseUrl) {
  return {
    baseUrl,
    register: (data, signal) => request(baseUrl, '/auth/register', { method: 'POST', body: data, signal }),
    login: (data, signal) => request(baseUrl, '/auth/login', { method: 'POST', body: data, signal }),
    fetchProfile: (token, signal) => request(baseUrl, '/profile', { token, signal }),
    fetchGrades: (token, signal) => request(baseUrl, '/grades', { token, signal }),
    addGrade: (token, body) => request(baseUrl, '/grades', { token, method: 'POST', body }),
    updateGrade: (token, id, body) => request(baseUrl, `/grades/${encodeURIComponent(id)}`, { token, method: 'PUT', body }),
    deleteGrade: (token, id) => request(baseUrl, `/grades/${encodeURIComponent(id)}`, { token, method: 'DELETE' }),
    ...(baseUrl === postgresTarget.baseUrl && {
      fetchToday: (token, signal) => request(baseUrl, '/today', { token, signal }),
      fetchDemoStudents: (token, signal) => request(baseUrl, '/demo/students', { token, signal, cache: 'no-store' }),
      fetchMyResults: (token, signal) => request(baseUrl, '/my-results', { token, signal, cache: 'no-store' }),
      postAssignmentResult: (token, id, body, signal) => request(baseUrl, `/assignments/${encodeURIComponent(id)}/results`,
        { token, method: 'POST', body, signal }),
      fetchCatalog: (resource, token, signal) => request(baseUrl, `/${resource}`, { token, signal }),
      writeCatalog: (resource, method, token, id, body, signal) => request(
        baseUrl, `/${resource}${id == null ? '' : `/${encodeURIComponent(id)}`}`,
        { token, method, body, signal },
      ),
    }),
  };
}

export const defaultApi = createApi(initialApiUrl);
