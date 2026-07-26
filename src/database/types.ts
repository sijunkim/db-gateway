/**
 * Database type definitions and constants.
 *
 * This module provides type-safe identifiers for all supported database types,
 * avoiding hardcoded strings throughout the codebase.
 *
 * @packageDocumentation
 */

/**
 * Enumeration of all supported database types.
 *
 * Use these values when registering databases, registering tools,
 * or creating database instances to avoid hardcoded strings.
 *
 * @enum {string}
 *
 * @example
 * ```typescript
 * import { DatabaseType } from './database/types';
 * import { registerDatabase } from './database/DatabaseRegistry';
 *
 * registerDatabase(DatabaseType.MySQL, MySqlOperations);
 * ```
 *
 * @example
 * ```typescript
 * import { DatabaseType, createDatabase } from './database/databaseFactory';
 *
 * const db = createDatabase(DatabaseType.MySQL);
 * await db.connect();
 * ```
 */
export enum DatabaseType {
  /** MySQL relational database */
  MySQL = 'mysql',
  /** MongoDB document database */
  MongoDB = 'mongodb',
  /** Redis in-memory key-value store */
  Redis = 'redis',
  /** Amazon Redshift data warehouse */
  Redshift = 'redshift',
  /** Elasticsearch search and analytics engine */
  Elasticsearch = 'elasticsearch',
  /** PostgreSQL relational database */
  PostgreSQL = 'postgresql',
  /** Amazon DynamoDB NoSQL database */
  DynamoDB = 'dynamodb',
  /** Apache Kafka distributed event streaming platform */
  Kafka = 'kafka',
}
