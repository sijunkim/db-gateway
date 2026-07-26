import { RedshiftSpecificOperations } from '../../database/redshift/RedshiftSpecificOperations';
import { hasProperty, hasStringProperty } from '../../utils/typeGuards';
import { getAlias, ToolArguments, ToolHandlerMap } from '../types';

/**
 * Creates a map of Redshift tool handlers that handle various Amazon Redshift operations.
 *
 * This factory function generates handlers for Redshift-specific operations including:
 * - Connection management (list connections)
 * - Basic SQL operations (execute query, show tables, describe table, database management)
 * - Schema operations (list, create, drop)
 * - Table design information (distribution style, sort keys, encoding, constraints)
 * - S3 data loading and unloading (COPY, UNLOAD)
 * - Table maintenance (VACUUM, ANALYZE, TRUNCATE)
 * - System monitoring (running queries, query history, query plans, locks, table stats)
 * - Cluster information
 * - User and permission management
 * - Workload Management (WLM) operations
 *
 * All handlers support an optional `alias` parameter to specify which Redshift
 * connection to use when multiple connections are configured.
 *
 * @param operations - The RedshiftSpecificOperations instance that provides Redshift functionality
 * @returns A map of tool names to their corresponding handler functions
 *
 * @example
 * ```typescript
 * const operations = new RedshiftSpecificOperations(redshiftClient);
 * const handlers = createRedshiftToolHandlers(operations);
 *
 * // Execute a handler with default connection
 * const result = await handlers.redshift_execute_query({
 *   query: 'SELECT * FROM sales LIMIT 100'
 * });
 *
 * // Load data from S3 with specific connection
 * const loadResult = await handlers.redshift_copy_from_s3({
 *   table_name: 'sales',
 *   s3_path: 's3://mybucket/data/',
 *   iam_role: 'arn:aws:iam::123456789012:role/RedshiftRole',
 *   alias: 'production'
 * });
 * ```
 */
export function createRedshiftToolHandlers(operations: RedshiftSpecificOperations): ToolHandlerMap {
  return {
    // Connection Management
    redshift_list_connections: () => operations.listConnections(),

    // Basic SQL Operations
    redshift_execute_query: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'query')) {
        throw new Error('Argument \'query\' must be a string.');
      }
      return operations.executeQuery(args.query, getAlias(args));
    },

    redshift_show_tables: (args: ToolArguments) => {
      const schema = hasStringProperty(args, 'schema') ? args.schema : undefined;
      return operations.showTables(schema, getAlias(args));
    },

    redshift_describe_table: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      const schema = hasStringProperty(args, 'schema') ? args.schema : undefined;
      return operations.describeTable(args.table_name, schema, getAlias(args));
    },

    redshift_use_database: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'database_name')) {
        throw new Error('Argument \'database_name\' must be a string.');
      }
      return operations.useDatabase(args.database_name, getAlias(args));
    },

    redshift_list_databases: (args: ToolArguments) => operations.listDatabases(getAlias(args)),

    redshift_get_schema: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      const schema = hasStringProperty(args, 'schema') ? args.schema : undefined;
      return operations.getSchema(args.table_name, schema, getAlias(args));
    },

    // Schema Operations
    redshift_list_schemas: (args: ToolArguments) => operations.listSchemas(getAlias(args)),

    redshift_create_schema: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'schema_name')) {
        throw new Error('Argument \'schema_name\' must be a string.');
      }
      return operations.createSchema(args.schema_name, getAlias(args));
    },

    redshift_drop_schema: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'schema_name')) {
        throw new Error('Argument \'schema_name\' must be a string.');
      }
      const cascade = hasProperty(args, 'cascade') ? Boolean(args.cascade) : undefined;
      return operations.dropSchema(args.schema_name, cascade, getAlias(args));
    },

    // Table Design Info
    redshift_get_table_dist_style: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      const schema = hasStringProperty(args, 'schema') ? args.schema : undefined;
      return operations.getTableDistStyle(args.table_name, schema, getAlias(args));
    },

    redshift_get_table_sort_keys: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      const schema = hasStringProperty(args, 'schema') ? args.schema : undefined;
      return operations.getTableSortKeys(args.table_name, schema, getAlias(args));
    },

    redshift_get_table_encoding: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      const schema = hasStringProperty(args, 'schema') ? args.schema : undefined;
      return operations.getTableEncoding(args.table_name, schema, getAlias(args));
    },

    redshift_get_table_constraints: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      const schema = hasStringProperty(args, 'schema') ? args.schema : undefined;
      return operations.getTableConstraints(args.table_name, schema, getAlias(args));
    },

    // S3 Data Loading
    redshift_copy_from_s3: (args: ToolArguments) => {
      if (typeof args?.table_name !== 'string') {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      if (typeof args?.s3_path !== 'string') {
        throw new Error('Argument \'s3_path\' must be a string.');
      }
      if (typeof args?.iam_role !== 'string') {
        throw new Error('Argument \'iam_role\' must be a string.');
      }
      return operations.copyFromS3(
        args.table_name,
        args.s3_path,
        args.iam_role,
        {
          format: args.format as 'CSV' | 'JSON' | 'PARQUET' | 'ORC' | 'AVRO' | undefined,
          delimiter: args.delimiter as string | undefined,
          ignoreHeader: args.ignore_header as number | undefined,
          region: args.region as string | undefined,
          gzip: args.gzip as boolean | undefined,
        },
        getAlias(args),
      );
    },

    redshift_unload_to_s3: (args: ToolArguments) => {
      if (typeof args?.query !== 'string') {
        throw new Error('Argument \'query\' must be a string.');
      }
      if (typeof args?.s3_path !== 'string') {
        throw new Error('Argument \'s3_path\' must be a string.');
      }
      if (typeof args?.iam_role !== 'string') {
        throw new Error('Argument \'iam_role\' must be a string.');
      }
      return operations.unloadToS3(
        args.query,
        args.s3_path,
        args.iam_role,
        {
          format: args.format as 'CSV' | 'JSON' | 'PARQUET' | undefined,
          delimiter: args.delimiter as string | undefined,
          header: args.header as boolean | undefined,
          parallel: args.parallel as boolean | undefined,
          gzip: args.gzip as boolean | undefined,
        },
        getAlias(args),
      );
    },

    // Table Maintenance
    redshift_vacuum: (args: ToolArguments) => {
      const tableName = hasStringProperty(args, 'table_name') ? args.table_name : undefined;
      return operations.vacuum(
        tableName,
        {
          full: args.full as boolean | undefined,
          sort: args.sort as boolean | undefined,
          delete: args.delete as boolean | undefined,
          reindex: args.reindex as boolean | undefined,
        },
        getAlias(args),
      );
    },

    redshift_analyze: (args: ToolArguments) => {
      const tableName = hasStringProperty(args, 'table_name') ? args.table_name : undefined;
      const schema = hasStringProperty(args, 'schema') ? args.schema : undefined;
      return operations.analyze(tableName, schema, getAlias(args));
    },

    redshift_truncate_table: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      const schema = hasStringProperty(args, 'schema') ? args.schema : undefined;
      return operations.truncateTable(args.table_name, schema, getAlias(args));
    },

    // System & Monitoring
    redshift_get_running_queries: (args: ToolArguments) => operations.getRunningQueries(getAlias(args)),

    redshift_get_query_history: (args: ToolArguments) => {
      const limit =
        hasProperty(args, 'limit') && typeof args.limit === 'number'
          ? args.limit
          : undefined;
      return operations.getQueryHistory(limit, getAlias(args));
    },

    redshift_get_query_plan: (args: ToolArguments) => {
      if (!hasProperty(args, 'query_id') || typeof args.query_id !== 'number') {
        throw new Error('Argument \'query_id\' must be a number.');
      }
      return operations.getQueryPlan(args.query_id, getAlias(args));
    },

    redshift_cancel_query: (args: ToolArguments) => {
      if (!hasProperty(args, 'pid') || typeof args.pid !== 'number') {
        throw new Error('Argument \'pid\' must be a number.');
      }
      return operations.cancelQuery(args.pid, getAlias(args));
    },

    redshift_get_locks: (args: ToolArguments) => operations.getLocks(getAlias(args)),

    redshift_get_table_stats: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      const schema = hasStringProperty(args, 'schema') ? args.schema : undefined;
      return operations.getTableStats(args.table_name, schema, getAlias(args));
    },

    redshift_get_disk_usage: (args: ToolArguments) => {
      const tableName = hasStringProperty(args, 'table_name') ? args.table_name : undefined;
      return operations.getDiskUsage(tableName, getAlias(args));
    },

    // Cluster Info
    redshift_get_cluster_info: (args: ToolArguments) => operations.getClusterInfo(getAlias(args)),
    redshift_get_node_info: (args: ToolArguments) => operations.getNodeInfo(getAlias(args)),

    // User & Permission Management
    redshift_list_users: (args: ToolArguments) => operations.listUsers(getAlias(args)),
    redshift_list_groups: (args: ToolArguments) => operations.listGroups(getAlias(args)),

    redshift_get_user_groups: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'username')) {
        throw new Error('Argument \'username\' must be a string.');
      }
      return operations.getUserGroups(args.username, getAlias(args));
    },

    // WLM
    redshift_get_wlm_config: (args: ToolArguments) => operations.getWLMConfig(getAlias(args)),
    redshift_get_wlm_queue_state: (args: ToolArguments) => operations.getWLMQueueState(getAlias(args)),
  };
}
