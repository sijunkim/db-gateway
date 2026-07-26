import { Database } from './Database';
import { createDatabase as createFromRegistry } from './DatabaseRegistry';
import { DatabaseType } from './types';

// Re-export DatabaseType for convenient access
export { DatabaseType } from './types';

// Import all database implementations to trigger self-registration
import './mysql/MySqlOperations';
import './mongodb/MongoDbOperations';
import './redis/RedisOperations';
import './redshift/RedshiftOperations';
import './elasticsearch/ElasticSearchOperations';
import './postgresql/PostgreSqlOperations';
import './dynamodb/DynamoDbOperations';
import './kafka/KafkaOperations';

/**
 * Factory function to create a database instance by type identifier.
 *
 * This function uses the Registry pattern to decouple database creation from
 * concrete implementations. Database types are automatically registered when
 * their implementation modules are imported (side-effect imports at the top
 * of this file).
 *
 * @param dbType - The database type (use {@link DatabaseType} enum for type safety)
 * @returns A new Database instance of the requested type
 * @throws {Error} If the database type is not registered or not supported
 *
 * @remarks
 * Each call to this function creates a new database instance. The instance
 * is not connected by default - you must call `connect()` on the returned
 * instance before performing any operations.
 *
 * @example
 * ```typescript
 * // Create a MySQL database instance (recommended - type safe)
 * const mysql = createDatabase(DatabaseType.MySQL);
 * await mysql.connect();
 * const ops = mysql.getOperations();
 *
 * // Create a MongoDB instance
 * const mongo = createDatabase(DatabaseType.MongoDB);
 * await mongo.connect();
 * ```
 *
 * @example
 * ```typescript
 * // Handle unsupported database types
 * try {
 *   const db = createDatabase('unsupported-db');
 * } catch (error) {
 *   console.error('Database type not supported:', error.message);
 * }
 * ```
 */
export function createDatabase(dbType: DatabaseType | string): Database {
  return createFromRegistry(dbType);
}
