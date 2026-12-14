import { test } from 'node:test';
import assert from 'node:assert/strict';

import { assertReadOnlyAllowed } from '../src/security/readOnly';
import { quoteMySqlIdentifier } from '../src/database/mysql/MySqlOperations';
import {
  assertRedshiftDelimiter,
  assertRedshiftIdentifier,
  assertRedshiftLiteral,
} from '../src/database/redshift/RedshiftOperations';

function withReadOnly(fn: () => void): void {
  const saved = process.env.READ_ONLY;
  process.env.READ_ONLY = 'true';
  try {
    fn();
  } finally {
    if (saved === undefined) delete process.env.READ_ONLY;
    else process.env.READ_ONLY = saved;
  }
}

test('read-only mode blocks MongoDB operators that write or run JavaScript', () => {
  withReadOnly(() => {
    const base = { dbName: 'app', collectionName: 'orders' };
    assert.throws(() => assertReadOnlyAllowed('mongodb_aggregate', { ...base, pipeline: [{ $match: {} }, { $out: 'users' }] }));
    assert.throws(() =>
      assertReadOnlyAllowed('mongodb_aggregate', { ...base, pipeline: [{ $merge: { into: 'x', whenMatched: 'replace' } }] }),
    );
    assert.throws(() =>
      assertReadOnlyAllowed('mongodb_aggregate', {
        ...base,
        pipeline: [{ $lookup: { from: 'a', pipeline: [{ $merge: 'b' }], as: 'c' } }],
      }),
    );
    assert.throws(() => assertReadOnlyAllowed('mongodb_find_many', { ...base, filter: { $where: 'while(true){}' } }));
    assert.throws(() =>
      assertReadOnlyAllowed('mongodb_find_one', {
        ...base,
        filter: { $expr: { $function: { body: 'function(){}', args: [], lang: 'js' } } },
      }),
    );
    assert.throws(() =>
      assertReadOnlyAllowed('mongodb_aggregate', { ...base, pipeline: [{ $group: { _id: 1, a: { $accumulator: {} } } }] }),
    );

    let deep: unknown = { a: 1 };
    for (let i = 0; i < 100; i++) deep = { n: deep };
    assert.throws(() => assertReadOnlyAllowed('mongodb_find_one', { ...base, filter: deep }));

    assert.doesNotThrow(() =>
      assertReadOnlyAllowed('mongodb_aggregate', { ...base, pipeline: [{ $match: { status: 'A' } }, { $group: { _id: '$x', n: { $sum: 1 } } }] }),
    );
    assert.doesNotThrow(() => assertReadOnlyAllowed('mongodb_find_many', { ...base, filter: { name: '$out' } }));
  });
});

test('MongoDB operators are untouched outside read-only mode', () => {
  const saved = process.env.READ_ONLY;
  delete process.env.READ_ONLY;
  try {
    assert.doesNotThrow(() => assertReadOnlyAllowed('mongodb_aggregate', { pipeline: [{ $out: 'users' }] }));
  } finally {
    if (saved !== undefined) process.env.READ_ONLY = saved;
  }
});

test('MySQL identifiers are quoted with embedded backticks doubled', () => {
  assert.equal(quoteMySqlIdentifier('users'), '`users`');
  assert.equal(quoteMySqlIdentifier('my table'), '`my table`');
  assert.equal(quoteMySqlIdentifier('a`b'), '`a``b`');
  assert.equal(
    quoteMySqlIdentifier('users` WHERE (SELECT SLEEP(5)) -- '),
    '`users`` WHERE (SELECT SLEEP(5)) -- `',
  );
});

test('Redshift identifiers must be plain or double-quoted names', () => {
  for (const ok of ['users', 'public.users', 'db.public.users', 'my_table$1', '"MyTable"', 'public."Mixed Case"', '"a""b"']) {
    assert.doesNotThrow(() => assertRedshiftIdentifier(ok, 'table_name'), ok);
  }
  for (const bad of ['t; DROP TABLE x', 'users--', 'a.b.c.d', '"unterminated', '"a"b"', '1abc', '', 'users ', 'x"; DROP TABLE y; --']) {
    assert.throws(() => assertRedshiftIdentifier(bad, 'table_name'), bad);
  }
});

test('Redshift literals and delimiters cannot close or escape their quotes', () => {
  assert.doesNotThrow(() => assertRedshiftLiteral('s3://bucket/path/', 's3_path'));
  assert.doesNotThrow(() => assertRedshiftLiteral('arn:aws:iam::123456789012:role/R', 'iam_role'));
  assert.throws(() => assertRedshiftLiteral("s3://b/'; DROP TABLE t; --", 's3_path'));
  assert.throws(() => assertRedshiftLiteral('s3://b/x\\', 's3_path'));

  for (const ok of [',', '|', '\t', '\\t']) assert.doesNotThrow(() => assertRedshiftDelimiter(ok), JSON.stringify(ok));
  for (const bad of ["'", '\\', ',,', "'; DROP TABLE t; --", '']) assert.throws(() => assertRedshiftDelimiter(bad), JSON.stringify(bad));
});
