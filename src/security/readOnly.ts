/**
 * Read-only mode enforcement for the DB Gateway.
 *
 * @remarks
 * When the `READ_ONLY` environment variable is set to `'true'` (intended for
 * production gateways), only side-effect-free read tools are exposed and
 * executable. The arbitrary-SQL tools (`*_execute_query`) stay available but are
 * restricted to SELECT-style statements via {@link isReadOnlySqlQuery}.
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
  'mysql_explain_query',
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
  'postgresql_explain_query',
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
 * Arbitrary-SQL tools that accept a free-form `query`. In read-only mode they
 * stay available but each statement must pass {@link isReadOnlySqlQuery}.
 *
 * @remarks
 * Batch variants (`*_execute_batch`) are intentionally excluded — they run
 * multiple statements and are fully blocked in read-only mode.
 */
export const CONDITIONAL_SQL_TOOLS: ReadonlySet<string> = new Set([
  'mysql_execute_query',
  'postgresql_execute_query',
  'redshift_execute_query',
]);

/**
 * Whether read-only mode is enabled via the `READ_ONLY` environment variable.
 *
 * @returns True if `READ_ONLY` equals the string `'true'`
 */
export function isReadOnly(): boolean {
  return process.env.READ_ONLY === 'true';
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

/**
 * Validates that a free-form SQL string is a read-only (SELECT-style) statement.
 *
 * @remarks
 * Conservative first-line check: strips comments, rejects multi-statement input
 * (a `;` separating statements) and `EXPLAIN ANALYZE` (which executes the inner
 * statement), then requires the leading keyword to be one of
 * SELECT / SHOW / DESCRIBE / DESC / EXPLAIN. CTE (`WITH`) is intentionally not
 * allowed because it can wrap a writing statement.
 *
 * @param sql - The SQL string to inspect
 * @returns True if the statement is a read-only query, false otherwise
 */
export function isReadOnlySqlQuery(sql: string): boolean {
  const stripped = sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ') // block comments
    .replace(/--[^\n]*/g, ' ') // line comments
    .trim()
    .replace(/;\s*$/, ''); // drop a single trailing semicolon

  if (stripped.length === 0) {
    return false;
  }
  if (stripped.includes(';')) {
    return false; // multi-statement
  }
  if (/^explain\s+analyze\b/i.test(stripped)) {
    return false; // EXPLAIN ANALYZE executes the statement
  }

  const firstWord = stripped.match(/^[a-zA-Z]+/)?.[0]?.toUpperCase();
  const allowed = new Set(['SELECT', 'SHOW', 'DESCRIBE', 'DESC', 'EXPLAIN']);
  return firstWord ? allowed.has(firstWord) : false;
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

  if (CONDITIONAL_SQL_TOOLS.has(toolName)) {
    const sql = typeof args.query === 'string' ? args.query : '';
    if (!isReadOnlySqlQuery(sql)) {
      throw new Error(
        `Read-only mode: only SELECT-style queries are allowed for '${toolName}'. ` +
          `Blocked statement: ${sql.slice(0, 100)}`,
      );
    }
    return;
  }

  if (!READ_TOOLS.has(toolName)) {
    throw new Error(`Read-only mode: tool '${toolName}' is disabled (write operation).`);
  }
}
