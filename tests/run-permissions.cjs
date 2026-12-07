const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdb-permissions-'));
try {
  const result = spawnSync(process.execPath, [
    '--test', '--test-reporter=spec', path.join(__dirname, 'fr-permissions.test.cjs')
  ], {
    stdio: 'inherit',
    env: { ...process.env, CDB_TEST_DB_DIR: fixtureDir }
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  // This uniquely named fixture belongs to the runner; no application database is used.
  if (path.dirname(fixtureDir) !== os.tmpdir()) throw new Error('Unexpected fixture location');
  fs.rmSync(fixtureDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
