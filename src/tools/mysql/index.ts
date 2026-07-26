import { Tool } from '../types';
import { registerTools } from '../ToolRegistry';
import { DatabaseType } from '../../database/types';

/**
 * Reusable alias property definition for MySQL connection identification.
 * Allows specifying an optional connection alias, defaulting to the default connection if omitted.
 */
const aliasProperty = {
  alias: {
    type: 'string',
    description: 'MySQL connection alias (optional, uses default if omitted)',
  },
} as const;

/**
 * MySQL tool definitions for the DB Gateway MCP server.
 * Provides comprehensive MySQL database operations including:
 * - Basic SQL operations (execute query, show tables, describe table)
 * - Database management (use database, list databases)
 * - Schema operations (get schema, get all schemas)
 * - Monitoring and diagnostics (show processlist, explain query)
 * - Index operations (list indexes)
 * - Table statistics and maintenance
 * - Server status and variables
 * - Process management
 * - Connection management
 * - Table relationships
 *
 * @example
 * ```typescript
 * // Execute a query
 * const result = await executeTool('mysql_execute_query', {
 *   query: 'SELECT * FROM users LIMIT 10'
 * });
 *
 * // Get table schema
 * const schema = await executeTool('mysql_get_schema', {
 *   table_name: 'users'
 * });
 * ```
 */
export const mysqlToolDefinitions: readonly Tool[] = [
  {
    name: 'mysql_execute_query',
    description: 'Execute SQL query on MySQL database',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        query: {
          type: 'string',
          description: 'SQL query to execute',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of rows to return (optional, truncates results if exceeded)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'mysql_show_tables',
    description: 'Show all tables in the current MySQL database',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'mysql_describe_table',
    description: 'Describe the structure of a MySQL table',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        table_name: {
          type: 'string',
          description: 'Name of the table to describe',
        },
      },
      required: ['table_name'],
    },
  },
  {
    name: 'mysql_use_database',
    description: 'Switch to a different MySQL database',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        database_name: {
          type: 'string',
          description: 'Name of the database to switch to',
        },
      },
      required: ['database_name'],
    },
  },
  {
    name: 'mysql_list_databases',
    description: 'List all databases the current user can see in MySQL',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'mysql_get_schema',
    description: 'Get the CREATE TABLE statement for a specific MySQL table',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        table_name: {
          type: 'string',
          description: 'The name of the table to get the schema for',
        },
      },
      required: ['table_name'],
    },
  },

  // ==================== Monitoring & Index Operations ====================
  {
    name: 'mysql_show_processlist',
    description: 'Show all running queries and connections in MySQL (SHOW FULL PROCESSLIST)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'mysql_explain_query',
    description: 'Get the execution plan for a SQL query (EXPLAIN)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        query: {
          type: 'string',
          description: 'SQL query to analyze (SELECT, UPDATE, DELETE, etc.)',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'mysql_list_indexes',
    description: 'List all indexes on a specific MySQL table',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        table_name: {
          type: 'string',
          description: 'Name of the table to list indexes for',
        },
      },
      required: ['table_name'],
    },
  },
  {
    name: 'mysql_table_stats',
    description: 'Get table statistics including row count, data size, and index size',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        table_name: {
          type: 'string',
          description: 'Name of a specific table (optional, shows all tables if not provided)',
        },
      },
    },
  },
  {
    name: 'mysql_show_status',
    description: 'Show MySQL server status variables (connections, queries, etc.)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        pattern: {
          type: 'string',
          description: 'LIKE pattern to filter status variables (e.g., \'Conn%\', \'Threads%\')',
        },
      },
    },
  },
  {
    name: 'mysql_show_variables',
    description: 'Show MySQL server configuration variables',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        pattern: {
          type: 'string',
          description: 'LIKE pattern to filter variables (e.g., \'max_%\', \'innodb%\')',
        },
      },
    },
  },
  {
    name: 'mysql_kill_process',
    description: 'Kill a MySQL connection/query by process ID',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        process_id: {
          type: 'number',
          description: 'Process ID to kill (from SHOW PROCESSLIST)',
        },
      },
      required: ['process_id'],
    },
  },

  // ==================== Connection Management ====================
  {
    name: 'mysql_list_connections',
    description: 'List all configured MySQL connections with their status (connected/disconnected)',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  // ==================== Full Schema Retrieval ====================
  {
    name: 'mysql_get_all_schemas',
    description: 'Get CREATE TABLE statements for all tables in the current database',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'mysql_get_table_relationships',
    description: 'Get all foreign key relationships between tables in the current database',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },

  // ==================== Batch Query Execution ====================
  {
    name: 'mysql_execute_batch',
    description: 'Execute multiple SQL queries sequentially on a single connection. Useful for running several queries at once. All queries share the same connection, so SET variables and temporary tables persist across queries. Returns an array of { query, result } pairs.',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        queries: {
          type: 'array',
          items: {
            type: 'string',
          },
          description: 'Array of SQL queries to execute sequentially',
        },
      },
      required: ['queries'],
    },
  },
];

/**
 * Register MySQL tools with the tool registry.
 * This makes all MySQL operations available through the MCP server.
 */
registerTools(DatabaseType.MySQL, mysqlToolDefinitions);
