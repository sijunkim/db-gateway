import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  assertReadOnlyAllowed,
  checkReadOnlySql,
  isAllowedInReadOnly,
  SqlDialect,
} from '../src/security/readOnly';

const DIALECTS: readonly SqlDialect[] = ['mysql', 'postgres'];

function allowed(sql: string, dialect: SqlDialect): void {
  assert.equal(checkReadOnlySql(sql, dialect), null, `expected allowed (${dialect}): ${sql}`);
}

function blocked(sql: string, dialect: SqlDialect): void {
  assert.notEqual(checkReadOnlySql(sql, dialect), null, `expected blocked (${dialect}): ${sql}`);
}

test('allows ordinary read statements', () => {
  for (const d of DIALECTS) {
    allowed('SELECT * FROM users', d);
    allowed('select id from users where name = \'a;b\'', d);
    allowed("SELECT ';' AS semi", d);
    allowed("SELECT '--x' AS dashes", d);
    allowed("SELECT '/* not a comment */'", d);
    allowed("SELECT 'it''s'", d);
    allowed('/* leading comment */ SELECT 1', d);
    allowed('SELECT 1 -- trailing comment', d);
    allowed('SELECT 1;', d);
    allowed('SELECT 1; -- done', d);
    allowed('  SELECT 1  ;  ', d);
    allowed("SELECT * FROM t WHERE name LIKE 'a!_b' ESCAPE '!'", d);
    allowed('SHOW TABLES', d);
    allowed('DESCRIBE users', d);
    allowed('DESC users', d);
    allowed('EXPLAIN SELECT * FROM users', d);
    allowed('(SELECT 1) UNION (SELECT 2)', d);
    allowed('SELECT intoxicated, analyze_count FROM t', d);
  }
  allowed('SELECT `select` FROM `my table`', 'mysql');
  allowed('SELECT 1 # mysql line comment', 'mysql');
  allowed('SELECT "a" FROM t', 'mysql');
  allowed('SELECT "Column" FROM "Table"', 'postgres');
  allowed('SELECT $$a;b$$', 'postgres');
  allowed('SELECT $tag$ ; DROP TABLE t $tag$', 'postgres');
  allowed('SELECT /* outer /* inner */ still comment */ 1', 'postgres');
  allowed('EXPLAIN (FORMAT JSON) SELECT 1', 'postgres');
  allowed('SELECT a$b FROM t', 'postgres');
});

test('blocks write and non-read statements', () => {
  for (const d of DIALECTS) {
    blocked('', d);
    blocked('   ', d);
    blocked('-- only a comment', d);
    blocked('DELETE FROM users', d);
    blocked('UPDATE users SET a = 1', d);
    blocked('INSERT INTO users VALUES (1)', d);
    blocked('DROP TABLE users', d);
    blocked('WITH x AS (DELETE FROM users RETURNING *) SELECT * FROM x', d);
    blocked('/* SELECT */ DELETE FROM users', d);
  }
});

test('blocks multiple statements, including ones hidden behind literals', () => {
  for (const d of DIALECTS) {
    blocked('SELECT 1; DELETE FROM users', d);
    blocked("SELECT '--'; DELETE FROM users", d);
    blocked("SELECT '/*'; DROP TABLE users; SELECT '*/'", d);
    blocked('SELECT 1;\nDELETE FROM users', d);
    blocked('SELECT 1; /* c */ DELETE FROM users', d);
  }
  blocked('SELECT "x"; DELETE FROM users', 'mysql');
  blocked('SELECT `a;b`; DELETE FROM users', 'mysql');
  blocked('SELECT $$x$$; DELETE FROM users', 'postgres');
});

test('blocks SELECT ... INTO', () => {
  for (const d of DIALECTS) {
    blocked("SELECT * FROM users INTO OUTFILE '/tmp/u.csv'", d);
    blocked("SELECT * FROM users INTO DUMPFILE '/tmp/u'", d);
    blocked('SELECT * INTO users_copy FROM users', d);
    blocked('select * into @v from users', d);
  }
});

test('keywords glued to a number are still seen', () => {
  for (const d of DIALECTS) {
    blocked("SELECT 1.0INTO OUTFILE '/tmp/x'", d);
    blocked("SELECT 1e0INTO OUTFILE '/tmp/x'", d);
    blocked("SELECT .1INTO OUTFILE '/tmp/x'", d);
    blocked('SELECT 1INTO @v', d);
    blocked('EXPLAIN 1ANALYZE SELECT 1', d);
    allowed('SELECT 1e10, 1.5E-3, .5, 0x1F, 42', d);
  }
});

test('blocks EXPLAIN that executes the statement', () => {
  for (const d of DIALECTS) {
    blocked('EXPLAIN ANALYZE DELETE FROM users', d);
    blocked('EXPLAIN ANALYZE SELECT 1', d);
    blocked('EXPLAIN (ANALYZE) DELETE FROM users', d);
    blocked('EXPLAIN (ANALYZE true, FORMAT JSON) DELETE FROM users', d);
    blocked('EXPLAIN ANALYSE DELETE FROM users', d);
    blocked('DESCRIBE ANALYZE DELETE FROM users', d);
    blocked('EXPLAIN /* x */ ANALYZE DELETE FROM users', d);
  }
});

test('fails closed where the scanner and the server could disagree', () => {
  for (const d of DIALECTS) {
    blocked("SELECT 'unterminated", d);
    blocked('SELECT 1 /* unterminated', d);
    blocked("SELECT 'a\\' INTO OUTFILE '/tmp/x' -- '", d);
    blocked("SELECT * FROM t WHERE name LIKE 'a\\_b'", d);
  }
  blocked('SELECT 1 /*! INTO OUTFILE \'/tmp/x\' */', 'mysql');
  blocked('SELECT 1 /*!50000 , 2 */', 'mysql');
  blocked('SELECT 1 /*M! , 2 */', 'mysql');
  blocked('SELECT 1 --1 INTO OUTFILE \'/tmp/x\'', 'mysql'); // `--1` is not a comment in MySQL
  blocked('SELECT /* a /* b */ 1 INTO t */', 'mysql'); // MySQL does not nest comments
  blocked('SELECT $$unterminated', 'postgres');
});

test('assertReadOnlyAllowed applies the SQL check per tool and dialect', () => {
  const saved = process.env.READ_ONLY;
  process.env.READ_ONLY = 'true';
  try {
    assert.doesNotThrow(() => assertReadOnlyAllowed('mysql_execute_query', { query: 'SELECT 1' }));
    assert.throws(() => assertReadOnlyAllowed('mysql_execute_query', { query: "SELECT '--'; DELETE FROM t" }));
    assert.throws(() => assertReadOnlyAllowed('postgresql_execute_query', { query: 'SELECT 1; DELETE FROM t' }));
    assert.throws(() => assertReadOnlyAllowed('redshift_execute_query', { query: 'SELECT * INTO t2 FROM t' }));
    assert.throws(() => assertReadOnlyAllowed('mysql_execute_query', {}));

    // EXPLAIN tools: the inner query must be a single plain SELECT.
    assert.doesNotThrow(() => assertReadOnlyAllowed('mysql_explain_query', { query: 'SELECT * FROM t' }));
    assert.doesNotThrow(() => assertReadOnlyAllowed('postgresql_explain_query', { query: 'SELECT * FROM t' }));
    assert.throws(() => assertReadOnlyAllowed('mysql_explain_query', { query: 'ANALYZE DELETE FROM t' }));
    assert.throws(() => assertReadOnlyAllowed('postgresql_explain_query', { query: 'SELECT 1; DROP TABLE t' }));
    assert.throws(() => assertReadOnlyAllowed('postgresql_explain_query', { query: 'DELETE FROM t' }));
    assert.throws(() => assertReadOnlyAllowed('mysql_explain_query', { query: 'EXPLAIN SELECT 1' }));

    // Write tools stay blocked, read tools stay allowed.
    assert.throws(() => assertReadOnlyAllowed('mysql_execute_batch', { queries: ['SELECT 1'] }));
    assert.throws(() => assertReadOnlyAllowed('redis_set', { key: 'k', value: 'v' }));
    assert.doesNotThrow(() => assertReadOnlyAllowed('mysql_show_tables', {}));
  } finally {
    if (saved === undefined) delete process.env.READ_ONLY;
    else process.env.READ_ONLY = saved;
  }
});

test('assertReadOnlyAllowed is a no-op outside read-only mode', () => {
  const saved = process.env.READ_ONLY;
  delete process.env.READ_ONLY;
  try {
    assert.doesNotThrow(() => assertReadOnlyAllowed('mysql_execute_query', { query: 'DELETE FROM t' }));
    assert.doesNotThrow(() => assertReadOnlyAllowed('redis_set', { key: 'k', value: 'v' }));
  } finally {
    if (saved !== undefined) process.env.READ_ONLY = saved;
  }
});

test('the explain tools stay listed in read-only mode', () => {
  assert.equal(isAllowedInReadOnly('mysql_explain_query'), true);
  assert.equal(isAllowedInReadOnly('postgresql_explain_query'), true);
  assert.equal(isAllowedInReadOnly('mysql_execute_batch'), false);
});
