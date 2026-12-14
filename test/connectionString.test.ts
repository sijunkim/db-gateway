import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  parseKafkaConnectionString,
  parseMySqlConnectionString,
  parseRedisConnectionString,
} from '../src/config/connectionString';

test('URL userinfo is percent-decoded exactly once', () => {
  assert.equal(parseMySqlConnectionString('mysql://u:p%40ss@h:3306/db?alias=a').password, 'p@ss');
  assert.equal(parseRedisConnectionString('redis://:s%3Acret@h:6379/0?alias=r').password, 's:cret');
});

test('query-parameter credentials keep "=" and are decoded once', () => {
  const my = (q: string) => parseMySqlConnectionString(`mysql://h:3306/db?alias=a&user=u&${q}`).password;
  assert.equal(my('password=abc=='), 'abc==');
  assert.equal(my('password=p%25ss'), 'p%ss');
  assert.equal(my('password=plain'), 'plain');
  const redis = (q: string) => parseRedisConnectionString(`redis://h:6379/0?alias=r&${q}`).password;
  assert.equal(redis('password=x%2541'), 'x%41');
  assert.equal(redis('password=tok=='), 'tok==');
});

test('a Kafka password containing "@" stays out of the broker list', () => {
  assert.deepEqual(parseKafkaConnectionString('kafka://user:p@ss@b1:9092,b2:9092?alias=k').brokers, ['b1:9092', 'b2:9092']);
  assert.deepEqual(parseKafkaConnectionString('kafka://user:pass@b1:9092?alias=k').brokers, ['b1:9092']);
  assert.deepEqual(parseKafkaConnectionString('kafka://b1:9092?alias=k').brokers, ['b1:9092']);
});
