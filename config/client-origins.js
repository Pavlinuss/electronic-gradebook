module.exports = function clientOrigins() {
  const { CLIENT_ORIGIN, FRONTEND_PORT } = process.env;
  const origins = (CLIENT_ORIGIN || (FRONTEND_PORT ? '' : 'http://localhost:5173'))
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  if (FRONTEND_PORT) {
    const port = Number(FRONTEND_PORT) === 80 ? '' : `:${FRONTEND_PORT}`;
    origins.push(`http://localhost${port}`, `http://127.0.0.1${port}`);
  }
  return origins;
};
