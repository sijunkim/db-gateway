/**
 * Factory module for creating and aggregating tool handlers from database connections.
 *
 * @remarks
 * This module provides the infrastructure for creating a unified map of tool
 * handlers from multiple database connections. Each database implementation is
 * responsible for creating its own handlers, and this module aggregates them
 * into a single handler map that can be used by the MCP server.
 *
 * The design follows the Factory pattern where database instances act as factories
 * for their respective handlers, promoting loose coupling and separation of concerns.
 *
 * @packageDocumentation
 */

import { Database } from '../database/Database';
import { ToolHandlerMap } from './types';
import { logger } from '../utils/logger';

/**
 * Map of database type identifiers to their Database instances.
 *
 * @remarks
 * This interface represents the available database connections in the system.
 * Each key is a database type identifier (e.g., 'mysql', 'mongodb') and each
 * value is the corresponding Database instance that manages that connection.
 *
 * @example
 * ```typescript
 * const connections: DatabaseConnectionMap = {
 *   mysql: new MySQLDatabase(mysqlConfig),
 *   postgresql: new PostgreSQLDatabase(pgConfig),
 *   mongodb: new MongoDatabase(mongoConfig),
 * };
 * ```
 */
export interface DatabaseConnectionMap {
  /**
   * Map of database type identifiers to Database instances.
   * Each Database instance is responsible for managing its connection
   * and creating appropriate tool handlers.
   */
  [dbType: string]: Database;
}

/**
 * Creates a unified tool handler map from multiple database connections.
 *
 * @param connections - Map of database type identifiers to Database instances
 * @returns Combined map of all tool handlers from all database connections
 *
 * @remarks
 * This function iterates through all provided database connections and delegates
 * to each Database instance's `createToolHandlers()` method. The results are
 * aggregated into a single ToolHandlerMap that contains handlers from all databases.
 *
 * The function also logs the number of handlers registered for each database type
 * to stderr, which is useful for debugging and monitoring tool registration.
 *
 * Design considerations:
 * - Each database is responsible for creating its own handlers (Factory pattern)
 * - Handler names from different databases should not conflict
 * - If conflicts occur, later registrations will overwrite earlier ones
 * - The function assumes all Database instances are properly initialized
 *
 * @example
 * ```typescript
 * import { createToolHandlers } from './toolHandlers';
 *
 * const connections = {
 *   mysql: mysqlDb,
 *   postgresql: pgDb,
 * };
 *
 * const handlers = createToolHandlers(connections);
 * // handlers now contains all MySQL and PostgreSQL tool handlers
 *
 * // Use handlers to process tool invocations
 * const result = await handlers['mysql_execute_query']({ query: 'SELECT 1' });
 * ```
 *
 * @throws May throw errors if any Database.createToolHandlers() implementation throws
 */
export function createToolHandlers(
  connections: DatabaseConnectionMap
): ToolHandlerMap {
  const handlers: ToolHandlerMap = {};

  for (const [dbType, db] of Object.entries(connections)) {
    const dbHandlers = db.createToolHandlers();
    Object.assign(handlers, dbHandlers);
    logger.error(
      `Registered ${Object.keys(dbHandlers).length} tool handlers for ${dbType}`
    );
  }

  return handlers;
}
