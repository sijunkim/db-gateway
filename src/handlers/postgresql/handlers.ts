import { RdbOperations } from '../../database/mysql/RdbOperations';
import { hasStringProperty } from '../../utils/typeGuards';
import { getAlias, ToolArguments, ToolHandlerMap } from '../types';

/**
 * Creates a map of PostgreSQL tool handlers that handle various database operations.
 *
 * This factory function generates handlers for PostgreSQL-specific operations including:
 * - Query execution with optional result limiting
 * - Table and database management
 * - Schema retrieval and inspection
 * - Index operations
 * - Process monitoring and management
 * - Connection lifecycle management
 * - Performance statistics
 * - Table relationship analysis
 *
 * @param operations - The RdbOperations instance that provides PostgreSQL database functionality
 * @returns A map of tool names to their corresponding handler functions
 *
 * @example
 * ```typescript
 * const operations = new RdbOperations(connectionPool);
 * const handlers = createPostgreSqlToolHandlers(operations);
 *
 * // Execute a handler
 * const result = await handlers.postgresql_execute_query({
 *   query: 'SELECT * FROM users LIMIT 10',
 *   alias: 'production'
 * });
 * ```
 */
export function createPostgreSqlToolHandlers(operations: RdbOperations): ToolHandlerMap {
  return {
    postgresql_execute_query: (args: ToolArguments) => {
      const limit = typeof (args as { limit?: unknown }).limit === 'number'
        ? (args as { limit: number }).limit
        : undefined;
      const alias = getAlias(args);
      if (!hasStringProperty(args, 'query')) {
        throw new Error('Argument \'query\' must be a string.');
      }
      return operations.executeQuery(args.query, alias, limit);
    },

    postgresql_show_tables: (args: ToolArguments) => {
      return operations.showTables(getAlias(args));
    },

    postgresql_describe_table: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      return operations.describeTable(args.table_name, getAlias(args));
    },

    postgresql_use_database: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'database_name')) {
        throw new Error('Argument \'database_name\' must be a string.');
      }
      return operations.useDatabase(args.database_name, getAlias(args));
    },

    postgresql_list_databases: (args: ToolArguments) => {
      return operations.listDatabases(getAlias(args));
    },

    postgresql_get_schema: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      return operations.getSchema(args.table_name, getAlias(args));
    },

    // Monitoring & Index Operations
    postgresql_show_processlist: (args: ToolArguments) => {
      return operations.showProcessList(getAlias(args));
    },

    postgresql_explain_query: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'query')) {
        throw new Error('Argument \'query\' must be a string.');
      }
      return operations.explainQuery(args.query, getAlias(args));
    },

    postgresql_list_indexes: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      return operations.listIndexes(args.table_name, getAlias(args));
    },

    postgresql_table_stats: (args: ToolArguments) => {
      const tableName = hasStringProperty(args, 'table_name') ? args.table_name : undefined;
      return operations.getTableStats(tableName, getAlias(args));
    },

    postgresql_show_status: (args: ToolArguments) => {
      return operations.showStatus(undefined, getAlias(args));
    },

    postgresql_show_variables: (args: ToolArguments) => {
      const pattern = hasStringProperty(args, 'pattern') ? args.pattern : undefined;
      return operations.showVariables(pattern, getAlias(args));
    },

    postgresql_kill_process: (args: ToolArguments) => {
      if (typeof args.process_id !== 'number') {
        throw new Error('Argument \'process_id\' must be a number.');
      }
      return operations.killProcess(args.process_id, getAlias(args));
    },

    // Connection Management
    postgresql_list_connections: () => {
      return operations.listConnections();
    },

    // Full Schema Retrieval
    postgresql_get_all_schemas: (args: ToolArguments) => {
      return operations.getAllSchemas(getAlias(args));
    },

    postgresql_get_table_relationships: (args: ToolArguments) => {
      return operations.getTableRelationships(getAlias(args));
    },

    postgresql_execute_batch: (args: ToolArguments) => {
      const queries = (args as { queries?: unknown }).queries;
      if (!Array.isArray(queries) || queries.length === 0) {
        throw new Error('Argument \'queries\' must be a non-empty array of SQL strings.');
      }
      for (let i = 0; i < queries.length; i++) {
        if (typeof queries[i] !== 'string') {
          throw new Error(`Argument 'queries[${i}]' must be a string.`);
        }
      }
      return operations.executeBatch(queries as string[], getAlias(args));
    },
  };
}
