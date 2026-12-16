const assert = require('node:assert/strict');

function isolatedDatabaseUrl(value) {
  const label = 'TEST_DATABASE_URL';
  let uri;
  try {
    uri = new URL(value);
  } catch {
    assert.fail(`${label} must be a valid local test database URL`);
  }
  assert.ok(['postgres:', 'postgresql:'].includes(uri.protocol), `${label}: unsupported protocol`);
  // Do not accept DNS names, multiple hosts, socket paths or options that can override the target.
  // Sequelize 6 retains IPv6 brackets in its connection host; restrict the suite to IPv4.
  assert.equal(uri.hostname, '127.0.0.1', `${label}: use the literal loopback IP 127.0.0.1`);
  assert.match(uri.pathname, /^\/[a-z][a-z0-9_-]*_test$/, `${label}: database name must end in _test`);
  assert.ok(!uri.search && !uri.hash, `${label}: query and fragment are not permitted`);
  return uri;
}

module.exports = { isolatedDatabaseUrl };
