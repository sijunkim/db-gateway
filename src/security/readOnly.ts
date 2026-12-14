/**
 * Read-only mode enforcement for the DB Gateway.
 *
 * @remarks
 * When the `READ_ONLY` environment variable is set to `'true'` (intended for
 * production gateways), only side-effect-free read tools are exposed and
 * executable. The arbitrary-SQL tools (`*_execute_query`, `*_explain_query`) stay
 * available but are restricted to single read statements via {@link checkReadOnlySql},
 * and each engine runs them inside a read-only transaction.
 *
 * This is a gateway-level guard that does NOT depend on database account
 * privileges — it protects connections whose credentials still allow writes.
 * It is a first line of defense (allowlist + statement check), complementary to
 * (not a replacement for) least-privilege DB accounts.
 *
 * @packageDocumentation
 */

import { ToolArguments } from '../handlers/types';

/**
 * Tools that only read data (no side effects) and are allowed in read-only mode.
 *
 * @remarks
 * Allowlist semantics: any tool NOT listed here (and not in
 * {@link CONDITIONAL_SQL_TOOLS}) is blocked in read-only mode. New tools are
 * therefore denied by default until explicitly classified as read-safe.
 */
export const READ_TOOLS: ReadonlySet<string> = new Set([
  // MySQL
  'mysql_show_tables',
  'mysql_describe_table',
  'mysql_use_database',
  'mysql_list_databases',
  'mysql_get_schema',
  'mysql_show_processlist',
  'mysql_list_indexes',
  'mysql_table_stats',
  'mysql_show_status',
  'mysql_show_variables',
  'mysql_list_connections',
  'mysql_get_all_schemas',
  'mysql_get_table_relationships',
  // PostgreSQL
  'postgresql_show_tables',
  'postgresql_describe_table',
  'postgresql_use_database',
  'postgresql_list_databases',
  'postgresql_get_schema',
  'postgresql_show_processlist',
  'postgresql_list_indexes',
  'postgresql_table_stats',
  'postgresql_show_status',
  'postgresql_show_variables',
  'postgresql_list_connections',
  'postgresql_get_all_schemas',
  'postgresql_get_table_relationships',
  // Redshift
  'redshift_show_tables',
  'redshift_describe_table',
  'redshift_use_database',
  'redshift_list_databases',
  'redshift_get_schema',
  'redshift_list_schemas',
  'redshift_get_table_dist_style',
  'redshift_get_table_sort_keys',
  'redshift_get_table_encoding',
  'redshift_get_table_constraints',
  'redshift_get_running_queries',
  'redshift_get_query_history',
  'redshift_get_query_plan',
  'redshift_get_locks',
  'redshift_get_table_stats',
  'redshift_get_disk_usage',
  'redshift_get_cluster_info',
  'redshift_get_node_info',
  'redshift_list_users',
  'redshift_list_groups',
  'redshift_get_user_groups',
  'redshift_get_wlm_config',
  'redshift_get_wlm_queue_state',
  'redshift_list_connections',
  // Redis
  'redis_get',
  'redis_hget',
  'redis_hgetall',
  'redis_lrange',
  'redis_smembers',
  'redis_sismember',
  'redis_zrange',
  'redis_keys',
  'redis_ttl',
  'redis_subscribe_test',
  'redis_info',
  'redis_dbsize',
  'redis_type',
  'redis_scan',
  'redis_list_connections',
  // Kafka
  'kafka_list_topics',
  'kafka_describe_topic',
  'kafka_get_topic_offsets',
  'kafka_get_topic_config',
  'kafka_list_consumer_groups',
  'kafka_describe_consumer_group',
  'kafka_get_consumer_group_offsets',
  'kafka_list_connections',
  'kafka_get_cluster_info',
  'kafka_get_messages',
  'kafka_get_latest_messages',
  'kafka_search_messages_by_timestamp',
  'kafka_search_messages_by_key',
  'kafka_search_messages_by_content',
  // Elasticsearch
  'elasticsearch_get_cluster_health',
  'elasticsearch_get_cluster_info',
  'elasticsearch_list_indices',
  'elasticsearch_get_index',
  'elasticsearch_get_mapping',
  'elasticsearch_get_index_settings',
  'elasticsearch_get_document',
  'elasticsearch_search',
  'elasticsearch_count',
  'elasticsearch_aggregate',
  'elasticsearch_list_aliases',
  'elasticsearch_list_connections',
  // MongoDB
  'mongodb_list_databases',
  'mongodb_list_collections',
  'mongodb_find_one',
  'mongodb_find_many',
  'mongodb_aggregate',
  'mongodb_collection_stats',
  'mongodb_list_indexes',
  'mongodb_count',
  'mongodb_distinct',
  // DynamoDB
  'dynamodb_list_tables',
  'dynamodb_describe_table',
  'dynamodb_get_item',
  'dynamodb_query',
  'dynamodb_scan',
  'dynamodb_batch_get_item',
]);

/**
 * SQL dialect a statement is lexed as. Redshift speaks the PostgreSQL wire
 * protocol and lexical rules, so it shares `'postgres'`.
 */
export type SqlDialect = 'mysql' | 'postgres';

/** How a conditional-SQL tool's `query` argument is checked in read-only mode. */
export interface ConditionalSqlTool {
  readonly dialect: SqlDialect;
  /**
   * True for `*_explain_query`, whose handler prepends `EXPLAIN` to `query`. The
   * inner query must then be a plain SELECT, so it cannot smuggle in an option
   * such as `ANALYZE` that makes EXPLAIN execute the statement.
   */
  readonly explain: boolean;
}

/**
 * Tools that take free-form SQL in `query`. In read-only mode they stay available,
 * but each call must pass {@link checkReadOnlySql}, and the operations layer runs
 * the statement inside a read-only transaction (see `runReadOnly` in each engine).
 *
 * @remarks
 * Batch variants (`*_execute_batch`) are intentionally excluded — they run
 * multiple statements and are fully blocked in read-only mode.
 */
export const CONDITIONAL_SQL_TOOLS: ReadonlyMap<string, ConditionalSqlTool> = new Map([
  ['mysql_execute_query', { dialect: 'mysql', explain: false }],
  ['mysql_explain_query', { dialect: 'mysql', explain: true }],
  ['postgresql_execute_query', { dialect: 'postgres', explain: false }],
  ['postgresql_explain_query', { dialect: 'postgres', explain: true }],
  ['redshift_execute_query', { dialect: 'postgres', explain: false }],
]);

/** `READ_ONLY` values that turn read-only mode on or off, compared case-insensitively after trimming. */
const READ_ONLY_ON: ReadonlySet<string> = new Set(['true', '1', 'yes', 'on']);
const READ_ONLY_OFF: ReadonlySet<string> = new Set(['', 'false', '0', 'no', 'off']);

/** Values already warned about, so an unrecognized setting is reported once rather than per call. */
const warnedReadOnlyValues = new Set<string>();

/**
 * Whether read-only mode is enabled via the `READ_ONLY` environment variable.
 *
 * @returns True for `true`/`1`/`yes`/`on` (any case, surrounding whitespace ignored)
 *   and for any value it does not recognize; false when unset or `false`/`0`/`no`/`off`
 *
 * @remarks
 * This used to require the exact string `'true'`, so `READ_ONLY=TRUE` or `READ_ONLY=1`
 * on a production gateway silently left every write tool enabled. An unrecognized
 * value now fails closed — read-only, with a warning on stderr — because someone who
 * set the variable at all most likely meant to protect the connection.
 */
export function isReadOnly(): boolean {
  const raw = process.env.READ_ONLY;
  if (raw === undefined) {
    return false;
  }
  const value = raw.trim().toLowerCase();
  if (READ_ONLY_ON.has(value)) {
    return true;
  }
  if (READ_ONLY_OFF.has(value)) {
    return false;
  }
  if (!warnedReadOnlyValues.has(raw)) {
    warnedReadOnlyValues.add(raw);
    console.error(
      `[db-gateway] Unrecognized READ_ONLY value '${raw}' — treating as read-only. Use true or false.`,
    );
  }
  return true;
}

/**
 * Whether a tool may be listed/called in read-only mode.
 *
 * @param toolName - The tool name to check
 * @returns True for read tools and conditional-SQL tools, false otherwise
 */
export function isAllowedInReadOnly(toolName: string): boolean {
  return READ_TOOLS.has(toolName) || CONDITIONAL_SQL_TOOLS.has(toolName);
}

/** Statement types allowed in read-only mode, by their first keyword. */
const READ_STATEMENTS: ReadonlySet<string> = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN']);

/** Keywords that turn EXPLAIN into "run the statement and time it". PostgreSQL accepts both spellings. */
const EXPLAIN_EXECUTES: ReadonlySet<string> = new Set(['ANALYZE', 'ANALYSE']);

/**
 * Splits a statement into the keywords and identifiers that sit outside string
 * literals, quoted identifiers and comments.
 *
 * @param sql - The statement to scan
 * @param dialect - Which engine's lexical rules to follow
 * @returns The upper-cased bare words in order, or the reason the statement is rejected
 *
 * @remarks
 * This replaces regex comment stripping, which did not know about string literals:
 * `SELECT '--'; DELETE FROM t` lost everything after `--`, `;` included, and passed.
 *
 * It fails closed wherever the scanner and the server could disagree about where a
 * literal or comment ends, because that disagreement is exactly how text gets hidden
 * from the check:
 * - A backslash inside a quoted literal is rejected. Whether it escapes the next
 *   character depends on server settings (`NO_BACKSLASH_ESCAPES` on MySQL,
 *   `standard_conforming_strings` on PostgreSQL) that this process cannot see.
 * - Unterminated literals and comments are rejected.
 * - MySQL executable comments (`/*! ... *\/`, MariaDB `/*M! ... *\/`) are rejected:
 *   MySQL runs their contents, so they are not comments at all.
 * - `;` followed by anything other than whitespace or comments is rejected.
 *
 * Dialect differences that matter: MySQL treats `#` as a line comment and `--` as one
 * only when followed by whitespace, does not nest block comments, and quotes
 * identifiers with backticks. PostgreSQL nests block comments and has dollar-quoted
 * strings (`$tag$ ... $tag$`).
 */
export function scanSqlWords(sql: string, dialect: SqlDialect): { words: string[] } | { reject: string } {
  const words: string[] = [];
  const n = sql.length;
  let ended = false; // saw a `;` — only whitespace and comments may follow
  let i = 0;

  const isSpace = (ch: string | undefined): boolean => ch !== undefined && ch.charCodeAt(0) <= 32;
  const isWordStart = (ch: string): boolean => /[A-Za-z_]/.test(ch) || ch.charCodeAt(0) >= 0x80;
  const isWordPart = (ch: string): boolean => /[A-Za-z0-9_$]/.test(ch) || ch.charCodeAt(0) >= 0x80;
  const skipLine = (from: number): number => {
    const nl = sql.indexOf('\n', from);
    return nl === -1 ? n : nl + 1;
  };

  while (i < n) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (isSpace(ch)) {
      i++;
      continue;
    }

    // Line comments
    if (ch === '-' && next === '-') {
      if (dialect === 'postgres' || i + 2 >= n || isSpace(sql[i + 2])) {
        i = skipLine(i + 2);
        continue;
      }
      // MySQL: `--x` is two minus operators, not a comment — fall through as punctuation.
    } else if (ch === '#' && dialect === 'mysql') {
      i = skipLine(i + 1);
      continue;
    }

    // Block comments
    if (ch === '/' && next === '*') {
      if (dialect === 'mysql') {
        if (sql[i + 2] === '!' || (sql[i + 2] === 'M' && sql[i + 3] === '!')) {
          return { reject: 'MySQL executable comments (/*! ... */) are not allowed' };
        }
        const close = sql.indexOf('*/', i + 2);
        if (close === -1) return { reject: 'unterminated comment' };
        i = close + 2;
      } else {
        let depth = 1;
        let j = i + 2;
        while (j < n && depth > 0) {
          if (sql[j] === '/' && sql[j + 1] === '*') {
            depth++;
            j += 2;
          } else if (sql[j] === '*' && sql[j + 1] === '/') {
            depth--;
            j += 2;
          } else {
            j++;
          }
        }
        if (depth > 0) return { reject: 'unterminated comment' };
        i = j;
      }
      continue;
    }

    // Everything below is a token, which may not follow a statement terminator.
    if (ended) {
      return { reject: 'multiple statements are not allowed' };
    }

    if (ch === ';') {
      ended = true;
      i++;
      continue;
    }

    // Quoted literals and identifiers: '...', "...", and `...` on MySQL. A doubled quote escapes itself.
    if (ch === "'" || ch === '"' || (ch === '`' && dialect === 'mysql')) {
      let j = i + 1;
      for (;;) {
        if (j >= n) return { reject: 'unterminated quoted string' };
        if (sql[j] === '\\') {
          return {
            reject:
              'backslashes inside quoted strings are not allowed (use another escape character, e.g. LIKE \'a!_b\' ESCAPE \'!\')',
          };
        }
        if (sql[j] === ch) {
          if (sql[j + 1] === ch) {
            j += 2;
            continue;
          }
          break;
        }
        j++;
      }
      i = j + 1;
      continue;
    }

    // PostgreSQL dollar-quoted strings: $$...$$ or $tag$...$tag$. A bare $1 is a parameter.
    if (ch === '$' && dialect === 'postgres') {
      const open = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (open) {
        const close = sql.indexOf(open[0], i + open[0].length);
        if (close === -1) return { reject: 'unterminated dollar-quoted string' };
        i = close + open[0].length;
        continue;
      }
      i++;
      continue;
    }

    if (isWordStart(ch)) {
      let j = i + 1;
      while (j < n && isWordPart(sql[j])) j++;
      words.push(sql.slice(i, j).toUpperCase());
      i = j;
      continue;
    }

    // Numbers: digits, one fraction, one exponent — and nothing else. Letters right
    // after a number are left for the word branch on the next pass, because MySQL
    // splits `1.0INTO` into `1.0` and `INTO`; swallowing them hid the keyword from
    // the check (`SELECT 1.0INTO OUTFILE ...`).
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(next ?? ''))) {
      const num = /^(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?/.exec(sql.slice(i));
      i += num ? num[0].length : 1;
      continue;
    }

    // Operators, parentheses, commas.
    i++;
  }

  return { words };
}

/**
 * Checks that a free-form SQL string is a single read-only statement.
 *
 * @param sql - The SQL string to inspect
 * @param dialect - Which engine's lexical rules to follow
 * @returns `null` if the statement is allowed, otherwise the reason it is rejected
 *
 * @remarks
 * A first-line check on top of the read-only transaction each engine runs the
 * statement in. It catches what that transaction does not: MySQL
 * `SELECT ... INTO OUTFILE` writes a file, not a table, and DDL hidden in a MySQL
 * executable comment would commit the transaction implicitly before running.
 *
 * Rules, applied to the words outside literals and comments (see {@link scanSqlWords}):
 * - The first keyword is SELECT, SHOW, DESCRIBE, DESC or EXPLAIN. CTEs (`WITH`) are
 *   not allowed because PostgreSQL lets a CTE wrap a writing statement.
 * - `INTO` does not appear: `SELECT ... INTO OUTFILE/DUMPFILE` writes files on MySQL,
 *   and `SELECT ... INTO new_table` creates a table on PostgreSQL and Redshift.
 * - An EXPLAIN/DESCRIBE statement does not contain `ANALYZE`/`ANALYSE`, which
 *   executes the explained statement — including `EXPLAIN (ANALYZE) DELETE ...`.
 *
 * Function calls with side effects (`pg_terminate_backend`, a stored function that
 * writes) cannot be recognized lexically. The read-only transaction stops the ones
 * that write data; a least-privilege database account is the only full defense.
 */
export function checkReadOnlySql(sql: string, dialect: SqlDialect): string | null {
  const scanned = scanSqlWords(sql, dialect);
  if ('reject' in scanned) {
    return scanned.reject;
  }
  const { words } = scanned;
  if (words.length === 0) {
    return 'empty statement';
  }
  const first = words[0];
  if (!READ_STATEMENTS.has(first)) {
    return `only SELECT, SHOW, DESCRIBE and EXPLAIN statements are allowed (got ${first})`;
  }
  if (words.includes('INTO')) {
    return 'INTO is not allowed (SELECT ... INTO writes a file or creates a table)';
  }
  if ((first === 'EXPLAIN' || first === 'DESCRIBE' || first === 'DESC') && words.some((w) => EXPLAIN_EXECUTES.has(w))) {
    return 'EXPLAIN ANALYZE is not allowed (it executes the statement)';
  }
  return null;
}

/**
 * Whether a free-form SQL string is a single read-only statement.
 *
 * @param sql - The SQL string to inspect
 * @param dialect - Which engine's lexical rules to follow
 * @returns True if {@link checkReadOnlySql} allows it
 */
export function isReadOnlySqlQuery(sql: string, dialect: SqlDialect): boolean {
  return checkReadOnlySql(sql, dialect) === null;
}

/**
 * MongoDB operators refused anywhere in a read tool's arguments in read-only mode.
 *
 * @remarks
 * `mongodb_aggregate` is a read tool, but a pipeline ending in `$out` or `$merge`
 * writes — it replaces or merges into another collection, in any database. `$where`,
 * `$function` and `$accumulator` run server-side JavaScript, which in a filter or
 * pipeline lets one call pin a CPU indefinitely (`while(true){}`).
 */
const MONGODB_READ_ONLY_FORBIDDEN: ReadonlySet<string> = new Set([
  '$out',
  '$merge',
  '$where',
  '$function',
  '$accumulator',
]);

/** Deeper than any real filter or pipeline; past this the arguments are refused rather than walked. */
const MAX_ARGUMENT_DEPTH = 64;

/**
 * Finds a forbidden MongoDB operator anywhere in a tool's arguments.
 *
 * @param value - The arguments, or a value nested inside them
 * @param depth - Current nesting depth
 * @returns The first forbidden key found, or undefined
 */
function findForbiddenMongoKey(value: unknown, depth = 0): string | undefined {
  if (depth > MAX_ARGUMENT_DEPTH) {
    return 'arguments nested too deeply';
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findForbiddenMongoKey(item, depth + 1);
      if (found) return found;
    }
    return undefined;
  }
  if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      if (MONGODB_READ_ONLY_FORBIDDEN.has(key)) return key;
      const found = findForbiddenMongoKey(item, depth + 1);
      if (found) return found;
    }
  }
  return undefined;
}

/**
 * Enforces the read-only policy for a tool invocation. No-op when read-only mode
 * is disabled.
 *
 * @param toolName - The tool being invoked
 * @param args - The tool arguments (used to read the `query` of SQL tools)
 * @throws {Error} If the tool is a write tool, or a conditional-SQL tool invoked
 *   with a non-SELECT statement
 */
export function assertReadOnlyAllowed(toolName: string, args: ToolArguments): void {
  if (!isReadOnly()) {
    return;
  }

  const sqlTool = CONDITIONAL_SQL_TOOLS.get(toolName);
  if (sqlTool) {
    const sql = typeof args.query === 'string' ? args.query : '';
    let reason = checkReadOnlySql(sql, sqlTool.dialect);
    if (!reason && sqlTool.explain) {
      const scanned = scanSqlWords(sql, sqlTool.dialect);
      if ('words' in scanned && scanned.words[0] !== 'SELECT') {
        reason = 'the query to explain must be a SELECT statement';
      }
    }
    if (reason) {
      throw new Error(
        `Read-only mode: '${toolName}' blocked — ${reason}. ` + `Statement: ${sql.slice(0, 100)}`,
      );
    }
    return;
  }

  if (!READ_TOOLS.has(toolName)) {
    throw new Error(`Read-only mode: tool '${toolName}' is disabled (write operation).`);
  }

  if (toolName.startsWith('mongodb_')) {
    const forbidden = findForbiddenMongoKey(args);
    if (forbidden) {
      throw new Error(
        `Read-only mode: '${toolName}' blocked — ${forbidden} is not allowed ($out/$merge write, $where/$function/$accumulator run server-side JavaScript).`,
      );
    }
  }
}
