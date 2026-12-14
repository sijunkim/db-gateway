import { Tool } from '../types';
import { registerTools, withConnectionAlias } from '../ToolRegistry';
import { DatabaseType } from '../../database/types';

/**
 * AWS Redshift tool definitions for the DB Gateway MCP server.
 * Provides comprehensive AWS Redshift data warehouse operations including:
 * - Basic SQL operations (execute query, show tables, describe table)
 * - Database management (use database, list databases)
 * - Schema operations (list, create, drop schemas)
 * - Table design info (distribution style, sort keys, encoding, constraints)
 * - S3 data loading (COPY from S3, UNLOAD to S3)
 * - Table maintenance (VACUUM, ANALYZE, TRUNCATE)
 * - System and monitoring (running queries, query history, query plan, locks, table stats)
 * - Cluster info (cluster info, node info, disk usage)
 * - User and permission management
 * - WLM (Workload Management) configuration and queue state
 *
 * @example
 * ```typescript
 * // Execute a query
 * const results = await executeTool('redshift_execute_query', {
 *   query: 'SELECT * FROM sales LIMIT 100'
 * });
 *
 * // Load data from S3
 * await executeTool('redshift_copy_from_s3', {
 *   table_name: 'sales',
 *   s3_path: 's3://my-bucket/data/',
 *   iam_role: 'arn:aws:iam::123456789012:role/RedshiftRole',
 *   format: 'CSV'
 * });
 * ```
 */
export const redshiftToolDefinitions: readonly Tool[] = withConnectionAlias(
  [
  // ==================== Basic SQL Operations ====================
  {
    name: 'redshift_execute_query',
    description: 'Execute SQL query on Redshift database',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'SQL query to execute' },
      },
      required: ['query'],
    },
  },
  {
    name: 'redshift_show_tables',
    description: 'Show all tables in a Redshift schema',
    inputSchema: {
      type: 'object',
      properties: {
        schema: { type: 'string', description: 'Schema name (default: public)' },
      },
    },
  },
  {
    name: 'redshift_describe_table',
    description: 'Describe the structure of a Redshift table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table to describe' },
        schema: { type: 'string', description: 'Schema name (default: public)' },
      },
      required: ['table_name'],
    },
  },
  {
    name: 'redshift_use_database',
    description: 'Switch to a different Redshift database (reconnects)',
    inputSchema: {
      type: 'object',
      properties: {
        database_name: { type: 'string', description: 'Name of the database to switch to' },
      },
      required: ['database_name'],
    },
  },
  {
    name: 'redshift_list_databases',
    description: 'List all databases in Redshift cluster',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'redshift_get_schema',
    description: 'Get the CREATE TABLE statement for a Redshift table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        schema: { type: 'string', description: 'Schema name (default: public)' },
      },
      required: ['table_name'],
    },
  },

  // ==================== Schema Operations ====================
  {
    name: 'redshift_list_schemas',
    description: 'List all schemas in the current Redshift database',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'redshift_create_schema',
    description: 'Create a new schema in Redshift',
    inputSchema: {
      type: 'object',
      properties: {
        schema_name: { type: 'string', description: 'Name of the schema to create' },
      },
      required: ['schema_name'],
    },
  },
  {
    name: 'redshift_drop_schema',
    description: 'Drop a schema from Redshift',
    inputSchema: {
      type: 'object',
      properties: {
        schema_name: { type: 'string', description: 'Name of the schema to drop' },
        cascade: {
          type: 'boolean',
          description: 'Drop all objects in the schema (default: false)',
        },
      },
      required: ['schema_name'],
    },
  },

  // ==================== Table Design Info ====================
  {
    name: 'redshift_get_table_dist_style',
    description: 'Get distribution style and distribution key of a Redshift table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        schema: { type: 'string', description: 'Schema name (default: public)' },
      },
      required: ['table_name'],
    },
  },
  {
    name: 'redshift_get_table_sort_keys',
    description: 'Get sort keys of a Redshift table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        schema: { type: 'string', description: 'Schema name (default: public)' },
      },
      required: ['table_name'],
    },
  },
  {
    name: 'redshift_get_table_encoding',
    description: 'Get column encoding/compression info of a Redshift table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        schema: { type: 'string', description: 'Schema name (default: public)' },
      },
      required: ['table_name'],
    },
  },
  {
    name: 'redshift_get_table_constraints',
    description: 'Get constraints (PK, FK, UNIQUE) of a Redshift table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        schema: { type: 'string', description: 'Schema name (default: public)' },
      },
      required: ['table_name'],
    },
  },

  // ==================== S3 Data Loading ====================
  {
    name: 'redshift_copy_from_s3',
    description: 'Load data from S3 into a Redshift table using COPY command',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Target table name' },
        s3_path: { type: 'string', description: 'S3 path (e.g., s3://bucket/path/)' },
        iam_role: { type: 'string', description: 'IAM role ARN for S3 access' },
        format: {
          type: 'string',
          enum: ['CSV', 'JSON', 'PARQUET', 'ORC', 'AVRO'],
          description: 'Data format',
        },
        delimiter: { type: 'string', description: 'Field delimiter for CSV' },
        ignore_header: { type: 'number', description: 'Number of header rows to skip' },
        region: { type: 'string', description: 'S3 bucket region' },
        gzip: { type: 'boolean', description: 'Whether the file is gzipped' },
      },
      required: ['table_name', 's3_path', 'iam_role'],
    },
  },
  {
    name: 'redshift_unload_to_s3',
    description: 'Unload query results to S3 using UNLOAD command',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'SELECT query to unload' },
        s3_path: { type: 'string', description: 'S3 destination path' },
        iam_role: { type: 'string', description: 'IAM role ARN for S3 access' },
        format: { type: 'string', enum: ['CSV', 'JSON', 'PARQUET'], description: 'Output format' },
        delimiter: { type: 'string', description: 'Field delimiter for CSV' },
        header: { type: 'boolean', description: 'Include header row' },
        parallel: { type: 'boolean', description: 'Enable parallel unload (default: true)' },
        gzip: { type: 'boolean', description: 'Compress output with gzip' },
      },
      required: ['query', 's3_path', 'iam_role'],
    },
  },

  // ==================== Table Maintenance ====================
  {
    name: 'redshift_vacuum',
    description: 'Run VACUUM to reclaim space and/or re-sort rows',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Table name (optional, vacuums all if omitted)' },
        full: { type: 'boolean', description: 'VACUUM FULL - reclaims space and re-sorts' },
        sort: { type: 'boolean', description: 'VACUUM SORT ONLY - only re-sorts' },
        delete: { type: 'boolean', description: 'VACUUM DELETE ONLY - only reclaims deleted space' },
        reindex: { type: 'boolean', description: 'VACUUM REINDEX - reinitializes interleaved sort keys' },
      },
    },
  },
  {
    name: 'redshift_analyze',
    description: 'Run ANALYZE to update table statistics for query optimization',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Table name (optional, analyzes all if omitted)' },
        schema: { type: 'string', description: 'Schema name (default: public)' },
      },
    },
  },
  {
    name: 'redshift_truncate_table',
    description: 'Truncate (empty) a Redshift table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Table name to truncate' },
        schema: { type: 'string', description: 'Schema name (default: public)' },
      },
      required: ['table_name'],
    },
  },

  // ==================== System & Monitoring ====================
  {
    name: 'redshift_get_running_queries',
    description: 'Get currently running queries in Redshift',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'redshift_get_query_history',
    description: 'Get recent query history from STL_QUERY',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'Maximum number of queries to return (default: 100)' },
      },
    },
  },
  {
    name: 'redshift_get_query_plan',
    description: 'Get execution plan for a specific query',
    inputSchema: {
      type: 'object',
      properties: {
        query_id: { type: 'number', description: 'Query ID from query history' },
      },
      required: ['query_id'],
    },
  },
  {
    name: 'redshift_cancel_query',
    description: 'Cancel a running query by PID',
    inputSchema: {
      type: 'object',
      properties: {
        pid: { type: 'number', description: 'Process ID of the query to cancel' },
      },
      required: ['pid'],
    },
  },
  {
    name: 'redshift_get_locks',
    description: 'Get current table locks in Redshift',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'redshift_get_table_stats',
    description: 'Get table statistics (size, row count, skew, etc.)',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Table name' },
        schema: { type: 'string', description: 'Schema name (default: public)' },
      },
      required: ['table_name'],
    },
  },
  {
    name: 'redshift_get_disk_usage',
    description: 'Get disk usage information for tables',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Table name (optional, shows top 50 if omitted)' },
      },
    },
  },

  // ==================== Cluster Info ====================
  {
    name: 'redshift_get_cluster_info',
    description: 'Get Redshift cluster information (database, user, version)',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'redshift_get_node_info',
    description:
      'Get Redshift disk usage information. Shows top tables by size (Serverless/Provisioned) or node disk space (Provisioned only)',
    inputSchema: { type: 'object', properties: {} },
  },

  // ==================== User & Permission Management ====================
  {
    name: 'redshift_list_users',
    description: 'List all users in Redshift',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'redshift_list_groups',
    description: 'List all groups in Redshift',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'redshift_get_user_groups',
    description: 'Get groups that a user belongs to',
    inputSchema: {
      type: 'object',
      properties: {
        username: { type: 'string', description: 'Username to query' },
      },
      required: ['username'],
    },
  },

  // ==================== WLM (Workload Management) ====================
  {
    name: 'redshift_get_wlm_config',
    description: 'Get WLM (Workload Management) configuration',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'redshift_get_wlm_queue_state',
    description: 'Get current WLM queue state (queued, executing queries)',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'redshift_list_connections',
    description: 'List all configured Redshift connections with their status (connected/disconnected)',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  ],
  'Redshift connection alias (optional, uses default if omitted)',
);

/**
 * Register Redshift tools with the tool registry.
 * This makes all AWS Redshift operations available through the MCP server.
 */
registerTools(DatabaseType.Redshift, redshiftToolDefinitions);
