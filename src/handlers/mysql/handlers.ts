import { RdbOperations } from '../../database/mysql/RdbOperations';
import { hasStringProperty } from '../../utils/typeGuards';
import { getAlias, ToolArguments, ToolHandlerMap } from '../types';

/**
 * Creates a map of MySQL tool handlers that handle various database operations.
 *
 * This factory function generates handlers for MySQL-specific operations including:
 * - Query execution with optional result limiting
 * - Table and database management
 * - Schema retrieval and inspection
 * - Index operations
 * - Process monitoring and management
 * - Connection lifecycle management
 * - Performance statistics
 *
 * @param operations - The RdbOperations instance that provides MySQL database functionality
 * @returns A map of tool names to their corresponding handler functions
 *
 * @example
 * ```typescript
 * const operations = new RdbOperations(connectionPool);
 * const handlers = createMySqlToolHandlers(operations);
 *
 * // Execute a handler
 * const result = await handlers.mysql_execute_query({
 *   query: 'SELECT * FROM users LIMIT 10',
 *   alias: 'production'
 * });
 * ```
 */
export function createMySqlToolHandlers(operations: RdbOperations): ToolHandlerMap {
  return {
    mysql_execute_query: (args: ToolArguments) => {
      const limit = typeof (args as { limit?: unknown }).limit === 'number'
        ? (args as { limit: number }).limit
        : undefined;
      const alias = getAlias(args);
      if (!hasStringProperty(args, 'query')) {
        throw new Error('Argument \'query\' must be a string.');
      }
      return operations.executeQuery(args.query, alias, limit);
    },

    mysql_show_tables: (args: ToolArguments) => {
      return operations.showTables(getAlias(args));
    },

    mysql_describe_table: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      return operations.describeTable(args.table_name, getAlias(args));
    },

    mysql_use_database: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'database_name')) {
        throw new Error('Argument \'database_name\' must be a string.');
      }
      return operations.useDatabase(args.database_name, getAlias(args));
    },

    mysql_list_databases: (args: ToolArguments) => {
      return operations.listDatabases(getAlias(args));
    },

    mysql_get_schema: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      return operations.getSchema(args.table_name, getAlias(args));
    },

    // Monitoring & Index Operations
    mysql_show_processlist: (args: ToolArguments) => {
      return operations.showProcessList(getAlias(args));
    },

    mysql_explain_query: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'query')) {
        throw new Error('Argument \'query\' must be a string.');
      }
      return operations.explainQuery(args.query, getAlias(args));
    },

    mysql_list_indexes: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      return operations.listIndexes(args.table_name, getAlias(args));
    },

    mysql_table_stats: (args: ToolArguments) => {
      const tableName = hasStringProperty(args, 'table_name') ? args.table_name : undefined;
      return operations.getTableStats(tableName, getAlias(args));
    },

    mysql_show_status: (args: ToolArguments) => {
      const pattern = hasStringProperty(args, 'pattern') ? args.pattern : undefined;
      return operations.showStatus(pattern, getAlias(args));
    },

    mysql_show_variables: (args: ToolArguments) => {
      const pattern = hasStringProperty(args, 'pattern') ? args.pattern : undefined;
      return operations.showVariables(pattern, getAlias(args));
    },

    mysql_kill_process: (args: ToolArguments) => {
      if (typeof args.process_id !== 'number') {
        throw new Error('Argument \'process_id\' must be a number.');
      }
      return operations.killProcess(args.process_id, getAlias(args));
    },

    // Connection Management
    mysql_list_connections: () => {
      return operations.listConnections();
    },

    // Full Schema Retrieval
    mysql_get_all_schemas: (args: ToolArguments) => {
      return operations.getAllSchemas(getAlias(args));
    },

    mysql_get_table_relationships: (args: ToolArguments) => {
      return operations.getTableRelationships(getAlias(args));
    },

    mysql_execute_batch: (args: ToolArguments) => {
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
