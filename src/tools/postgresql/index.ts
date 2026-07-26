import { Tool } from '../types';
import { registerTools } from '../ToolRegistry';
import { DatabaseType } from '../../database/types';

/**
 * Reusable alias property definition for PostgreSQL connection identification.
 * Allows specifying an optional connection alias, defaulting to the default connection if omitted.
 */
const aliasProperty = {
  alias: {
    type: 'string',
    description: 'PostgreSQL connection alias (optional, uses default if omitted)',
  },
} as const;

/**
 * PostgreSQL tool definitions for the DB Gateway MCP server.
 * Provides comprehensive PostgreSQL database operations including:
 * - Basic SQL operations (execute query, show tables, describe table)
 * - Database management (use database, list databases)
 * - Schema operations (get schema, get all schemas)
 * - Monitoring and diagnostics (show processlist, explain query)
 * - Index operations (list indexes)
 * - Table statistics and performance metrics
 * - Server status and configuration variables
 * - Process management and termination
 * - Connection management
 * - Table relationships and foreign keys
 *
 * @example
 * ```typescript
 * // Execute a query
 * const result = await executeTool('postgresql_execute_query', {
 *   query: 'SELECT * FROM users LIMIT 10'
 * });
 *
 * // Get table schema
 * const schema = await executeTool('postgresql_get_schema', {
 *   table_name: 'users'
 * });
 * ```
 */
export const postgresqlToolDefinitions: readonly Tool[] = [
  {
    name: 'postgresql_execute_query',
    description: 'Execute SQL query on PostgreSQL database',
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
    name: 'postgresql_show_tables',
    description: 'Show all tables in the current PostgreSQL database (public schema)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'postgresql_describe_table',
    description: 'Describe the structure of a PostgreSQL table',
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
    name: 'postgresql_use_database',
    description: 'Switch to a different PostgreSQL database (reconnects)',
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
    name: 'postgresql_list_databases',
    description: 'List all databases the current user can see in PostgreSQL',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'postgresql_get_schema',
    description: 'Get the schema information for a specific PostgreSQL table',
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
    name: 'postgresql_show_processlist',
    description: 'Show all active queries and connections in PostgreSQL (pg_stat_activity)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'postgresql_explain_query',
    description: 'Get the execution plan for a SQL query (EXPLAIN FORMAT JSON)',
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
    name: 'postgresql_list_indexes',
    description: 'List all indexes on a specific PostgreSQL table',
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
    name: 'postgresql_table_stats',
    description: 'Get table statistics including row count, size, and vacuum info',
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
    name: 'postgresql_show_status',
    description: 'Show PostgreSQL database statistics (connections, transactions, cache hits)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'postgresql_show_variables',
    description: 'Show PostgreSQL server configuration variables (pg_settings)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        pattern: {
          type: 'string',
          description: 'Pattern to filter variable names (e.g., \'work_mem\', \'shared\')',
        },
      },
    },
  },
  {
    name: 'postgresql_kill_process',
    description: 'Terminate a PostgreSQL connection/query by PID (pg_terminate_backend)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        process_id: {
          type: 'number',
          description: 'Process ID to terminate (from pg_stat_activity)',
        },
      },
      required: ['process_id'],
    },
  },

  // ==================== Connection Management ====================
  {
    name: 'postgresql_list_connections',
    description: 'List all configured PostgreSQL connections with their status (connected/disconnected)',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },

  // ==================== Full Schema Retrieval ====================
  {
    name: 'postgresql_get_all_schemas',
    description: 'Get schema information for all tables in the current database (public schema)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'postgresql_get_table_relationships',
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
    name: 'postgresql_execute_batch',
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
 * Register PostgreSQL tools with the tool registry.
 * This makes all PostgreSQL operations available through the MCP server.
 */
registerTools(DatabaseType.PostgreSQL, postgresqlToolDefinitions);
