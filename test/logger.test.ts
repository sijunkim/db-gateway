import { test } from 'node:test';
import assert from 'node:assert/strict';

import { formatToolArgs, maskSqlSecrets } from '../src/utils/logger';

test('credentials inside SQL are masked', () => {
  assert.equal(maskSqlSecrets("CREATE USER bob IDENTIFIED BY 's3cr''et'"), "CREATE USER bob IDENTIFIED BY '***'");
  assert.equal(
    maskSqlSecrets("ALTER USER bob IDENTIFIED WITH caching_sha2_password BY 'pw'"),
    "ALTER USER bob IDENTIFIED WITH caching_sha2_password BY '***'",
  );
  assert.equal(maskSqlSecrets("ALTER ROLE r PASSWORD 'pw'"), "ALTER ROLE r PASSWORD '***'");
  assert.equal(
    maskSqlSecrets("COPY t FROM 's3://b' CREDENTIALS 'aws_access_key_id=A;aws_secret_access_key=B'"),
    "COPY t FROM 's3://b' CREDENTIALS '***'",
  );
  assert.equal(maskSqlSecrets("SELECT * FROM users WHERE name = 'x'"), "SELECT * FROM users WHERE name = 'x'");
});

test('credential-named arguments are not logged', () => {
  const out = formatToolArgs({ password: 'hunter2', api_key: 'k', table_name: 'users' });
  assert.ok(!out.includes('hunter2'));
  assert.ok(!out.includes(': k'));
  assert.ok(out.includes('table_name: users'));
});
