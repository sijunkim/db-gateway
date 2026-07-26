/**
 * Format options for COPY and UNLOAD operations in Redshift.
 */
type CopyFormat = 'CSV' | 'JSON' | 'PARQUET' | 'ORC' | 'AVRO';

/**
 * Format options for UNLOAD operations in Redshift.
 */
type UnloadFormat = 'CSV' | 'JSON' | 'PARQUET';

/**
 * Options for configuring COPY operations from S3 to Redshift.
 *
 * @interface CopyFromS3Options
 */
interface CopyFromS3Options {
  /**
   * The file format of the source data.
   */
  format?: CopyFormat;

  /**
   * The delimiter character for CSV files (default: ',').
   */
  delimiter?: string;

  /**
   * Number of header rows to skip (for CSV files).
   */
  ignoreHeader?: number;

  /**
   * AWS region where the S3 bucket is located.
   */
  region?: string;

  /**
   * Whether the files are GZIP compressed.
   */
  gzip?: boolean;
}

/**
 * Options for configuring UNLOAD operations from Redshift to S3.
 *
 * @interface UnloadToS3Options
 */
interface UnloadToS3Options {
  /**
   * The output file format.
   */
  format?: UnloadFormat;

  /**
   * The delimiter character for CSV output (default: ',').
   */
  delimiter?: string;

  /**
   * Whether to include column headers in the output.
   */
  header?: boolean;

  /**
   * Whether to enable parallel unload (default: true).
   */
  parallel?: boolean;

  /**
   * Whether to compress the output with GZIP.
   */
  gzip?: boolean;
}

/**
 * Options for configuring VACUUM operations on Redshift tables.
 *
 * @interface VacuumOptions
 */
interface VacuumOptions {
  /**
   * Perform a full vacuum (reclaims space and sorts).
   */
  full?: boolean;

  /**
   * Only sort the table, don't reclaim space.
   */
  sort?: boolean;

  /**
   * Only delete marked rows, don't sort.
   */
  delete?: boolean;

  /**
   * Reindex the table after vacuum.
   */
  reindex?: boolean;
}

/**
 * Connection information for a Redshift instance.
 *
 * This interface provides metadata about a configured Redshift connection,
 * including cluster endpoint information and connection status.
 *
 * @interface RedshiftConnectionInfo
 *
 * @example
 * ```typescript
 * const connections = await redshift.listConnections();
 * connections.forEach(conn => {
 *   console.log(`${conn.alias}: ${conn.isConnected ? 'connected' : 'disconnected'}`);
 *   console.log(`  Endpoint: ${conn.host}:${conn.port}/${conn.database}`);
 * });
 * ```
 */
export interface RedshiftConnectionInfo {
  /** Unique identifier for this connection */
  alias: string;
  /** Redshift cluster hostname */
  host: string;
  /** Redshift cluster port number */
  port: number;
  /** Database name */
  database: string;
  /** Whether this is the default connection when alias is not specified */
  isDefault: boolean;
  /** Whether the connection pool is currently active */
  isConnected: boolean;
}

/**
 * RedshiftSpecificOperations interface defining all operations
 * available for Amazon Redshift data warehouse management.
 *
 * This interface provides methods for SQL operations, schema management,
 * S3 data loading/unloading, table maintenance, monitoring, and workload management.
 *
 * All methods accept an optional `alias` parameter as the last argument
 * to specify which Redshift connection to use. If not provided,
 * the default connection will be used.
 *
 * @interface RedshiftSpecificOperations
 */
export interface RedshiftSpecificOperations {
  // ==================== Connection Management ====================

  /**
   * Lists all configured Redshift connections with their status.
   *
   * @returns A promise resolving to an array of connection information
   *
   * @example
   * ```typescript
   * const connections = await operations.listConnections();
   * connections.forEach(c => console.log(`${c.alias}: ${c.isConnected ? 'connected' : 'disconnected'}`));
   * ```
   */
  listConnections(): Promise<RedshiftConnectionInfo[]>;

  /**
   * Returns the list of configured connection aliases.
   *
   * @returns An array of alias strings
   *
   * @example
   * ```typescript
   * const aliases = operations.getAliases(); // ['production', 'staging']
   * ```
   */
  getAliases(): string[];

  // ==================== Basic SQL Operations ====================

  /**
   * Executes a raw SQL query on the Redshift cluster.
   *
   * @param query - The SQL query string to execute
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the query result rows
   *
   * @example
   * ```typescript
   * const results = await operations.executeQuery('SELECT * FROM users LIMIT 10');
   * ```
   */
  executeQuery(query: string, alias?: string): Promise<unknown>;

  /**
   * Lists all tables in a specific schema.
   *
   * @param schema - The schema name (default: 'public')
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of table information
   *
   * @example
   * ```typescript
   * const tables = await operations.showTables('public');
   * ```
   */
  showTables(schema?: string, alias?: string): Promise<unknown>;

  /**
   * Retrieves the column information for a specific table.
   *
   * @param tableName - The name of the table
   * @param schema - The schema name (default: 'public')
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to column details including types and constraints
   *
   * @example
   * ```typescript
   * const columns = await operations.describeTable('users', 'public');
   * ```
   */
  describeTable(tableName: string, schema?: string, alias?: string): Promise<unknown>;

  /**
   * Switches the active database connection to a different database.
   *
   * @param databaseName - The name of the database to switch to
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to a success message
   *
   * @example
   * ```typescript
   * await operations.useDatabase('analytics');
   * ```
   */
  useDatabase(databaseName: string, alias?: string): Promise<unknown>;

  /**
   * Lists all databases in the Redshift cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of database information
   *
   * @example
   * ```typescript
   * const databases = await operations.listDatabases();
   * ```
   */
  listDatabases(alias?: string): Promise<unknown>;

  /**
   * Retrieves the DDL (CREATE TABLE) statement for a specific table.
   *
   * @param tableName - The name of the table
   * @param schema - The schema name (default: 'public')
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the table definition statement
   *
   * @example
   * ```typescript
   * const ddl = await operations.getSchema('users', 'public');
   * ```
   */
  getSchema(tableName: string, schema?: string, alias?: string): Promise<unknown>;

  // ==================== Schema Operations ====================

  /**
   * Lists all schemas in the current database.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of schema information
   *
   * @example
   * ```typescript
   * const schemas = await operations.listSchemas();
   * ```
   */
  listSchemas(alias?: string): Promise<unknown>;

  /**
   * Creates a new schema in the current database.
   *
   * @param schemaName - The name of the schema to create
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to a success response
   *
   * @example
   * ```typescript
   * await operations.createSchema('analytics');
   * ```
   */
  createSchema(schemaName: string, alias?: string): Promise<unknown>;

  /**
   * Drops an existing schema from the current database.
   *
   * @param schemaName - The name of the schema to drop
   * @param cascade - Whether to drop all objects in the schema (default: false)
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to a success response
   *
   * @example
   * ```typescript
   * await operations.dropSchema('old_schema', true);
   * ```
   */
  dropSchema(schemaName: string, cascade?: boolean, alias?: string): Promise<unknown>;

  // ==================== Table Design Info (Redshift-specific) ====================

  /**
   * Retrieves the distribution style and distribution key for a table.
   *
   * @param tableName - The name of the table
   * @param schema - The schema name (default: 'public')
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to distribution information
   *
   * @example
   * ```typescript
   * const distStyle = await operations.getTableDistStyle('users', 'public');
   * console.log(distStyle.diststyle); // 'EVEN', 'KEY', or 'ALL'
   * ```
   */
  getTableDistStyle(tableName: string, schema?: string, alias?: string): Promise<unknown>;

  /**
   * Retrieves the sort keys for a table.
   *
   * @param tableName - The name of the table
   * @param schema - The schema name (default: 'public')
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to sort key information
   *
   * @example
   * ```typescript
   * const sortKeys = await operations.getTableSortKeys('users', 'public');
   * ```
   */
  getTableSortKeys(tableName: string, schema?: string, alias?: string): Promise<unknown>;

  /**
   * Retrieves the column encoding (compression) settings for a table.
   *
   * @param tableName - The name of the table
   * @param schema - The schema name (default: 'public')
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to encoding information for each column
   *
   * @example
   * ```typescript
   * const encoding = await operations.getTableEncoding('users', 'public');
   * ```
   */
  getTableEncoding(tableName: string, schema?: string, alias?: string): Promise<unknown>;

  /**
   * Retrieves the constraints (primary key, foreign key, etc.) for a table.
   *
   * @param tableName - The name of the table
   * @param schema - The schema name (default: 'public')
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to constraint information
   *
   * @example
   * ```typescript
   * const constraints = await operations.getTableConstraints('users', 'public');
   * ```
   */
  getTableConstraints(tableName: string, schema?: string, alias?: string): Promise<unknown>;

  // ==================== Data Loading (S3 Integration) ====================

  /**
   * Loads data from S3 into a Redshift table using the COPY command.
   *
   * @param tableName - The name of the target table
   * @param s3Path - The S3 path to the source data (e.g., 's3://bucket/path/to/data')
   * @param iamRole - The IAM role ARN with permissions to access S3
   * @param options - Optional configuration for the COPY operation
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to a success response
   *
   * @example
   * ```typescript
   * await operations.copyFromS3(
   *   'users',
   *   's3://my-bucket/data/users.csv',
   *   'arn:aws:iam::123456789:role/RedshiftCopyRole',
   *   { format: 'CSV', delimiter: ',', ignoreHeader: 1 }
   * );
   * ```
   */
  copyFromS3(
    tableName: string,
    s3Path: string,
    iamRole: string,
    options?: CopyFromS3Options,
    alias?: string,
  ): Promise<unknown>;

  /**
   * Unloads data from a Redshift query result to S3 using the UNLOAD command.
   *
   * @param query - The SQL query whose results will be unloaded
   * @param s3Path - The S3 path where data will be written
   * @param iamRole - The IAM role ARN with permissions to write to S3
   * @param options - Optional configuration for the UNLOAD operation
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to a success response
   *
   * @example
   * ```typescript
   * await operations.unloadToS3(
   *   'SELECT * FROM users WHERE active = true',
   *   's3://my-bucket/exports/active_users',
   *   'arn:aws:iam::123456789:role/RedshiftUnloadRole',
   *   { format: 'PARQUET', header: true }
   * );
   * ```
   */
  unloadToS3(
    query: string,
    s3Path: string,
    iamRole: string,
    options?: UnloadToS3Options,
    alias?: string,
  ): Promise<unknown>;

  // ==================== Table Maintenance ====================

  /**
   * Runs VACUUM on a table or the entire database to reclaim space and sort rows.
   *
   * @param tableName - Optional table name (vacuums entire database if not provided)
   * @param options - Optional vacuum configuration
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to a success response
   *
   * @example
   * ```typescript
   * await operations.vacuum('users', { full: true });
   * ```
   */
  vacuum(tableName?: string, options?: VacuumOptions, alias?: string): Promise<unknown>;

  /**
   * Runs ANALYZE on a table or the entire database to update table statistics.
   *
   * @param tableName - Optional table name (analyzes entire database if not provided)
   * @param schema - The schema name (default: 'public')
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to a success response
   *
   * @example
   * ```typescript
   * await operations.analyze('users', 'public');
   * ```
   */
  analyze(tableName?: string, schema?: string, alias?: string): Promise<unknown>;

  /**
   * Truncates a table, removing all rows quickly without logging individual row deletions.
   *
   * @param tableName - The name of the table to truncate
   * @param schema - The schema name (default: 'public')
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to a success response
   *
   * @example
   * ```typescript
   * await operations.truncateTable('staging_data', 'public');
   * ```
   */
  truncateTable(tableName: string, schema?: string, alias?: string): Promise<unknown>;

  // ==================== System & Monitoring (STL/STV/SVV views) ====================

  /**
   * Retrieves all currently running queries on the cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of running query information
   *
   * @example
   * ```typescript
   * const queries = await operations.getRunningQueries();
   * queries.forEach(q => console.log(q.query, q.duration_seconds));
   * ```
   */
  getRunningQueries(alias?: string): Promise<unknown>;

  /**
   * Retrieves the query execution history.
   *
   * @param limit - The maximum number of queries to return (default: 100)
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of historical query information
   *
   * @example
   * ```typescript
   * const history = await operations.getQueryHistory(50);
   * ```
   */
  getQueryHistory(limit?: number, alias?: string): Promise<unknown>;

  /**
   * Retrieves the execution plan for a specific query.
   *
   * @param queryId - The query ID to retrieve the plan for
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the query execution plan
   *
   * @example
   * ```typescript
   * const plan = await operations.getQueryPlan(12345);
   * ```
   */
  getQueryPlan(queryId: number, alias?: string): Promise<unknown>;

  /**
   * Cancels a running query by its process ID.
   *
   * @param pid - The process ID of the query to cancel
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to a success response
   *
   * @example
   * ```typescript
   * await operations.cancelQuery(9876);
   * ```
   */
  cancelQuery(pid: number, alias?: string): Promise<unknown>;

  /**
   * Retrieves information about table locks in the cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of lock information
   *
   * @example
   * ```typescript
   * const locks = await operations.getLocks();
   * ```
   */
  getLocks(alias?: string): Promise<unknown>;

  /**
   * Retrieves statistics for a specific table including size, row count, and skew.
   *
   * @param tableName - The name of the table
   * @param schema - The schema name (default: 'public')
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to table statistics
   *
   * @example
   * ```typescript
   * const stats = await operations.getTableStats('users', 'public');
   * console.log(stats.tbl_rows, stats.size_mb);
   * ```
   */
  getTableStats(tableName: string, schema?: string, alias?: string): Promise<unknown>;

  /**
   * Retrieves disk usage information for tables.
   *
   * @param tableName - Optional table name (returns top 50 tables by size if not provided)
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to disk usage information
   *
   * @example
   * ```typescript
   * const usage = await operations.getDiskUsage('users');
   * ```
   */
  getDiskUsage(tableName?: string, alias?: string): Promise<unknown>;

  // ==================== Cluster Info ====================

  /**
   * Retrieves general information about the Redshift cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to cluster information including database, user, and version
   *
   * @example
   * ```typescript
   * const info = await operations.getClusterInfo();
   * console.log(info.version);
   * ```
   */
  getClusterInfo(alias?: string): Promise<unknown>;

  /**
   * Retrieves node-level information for the cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to node information or disk usage by table
   *
   * @example
   * ```typescript
   * const nodeInfo = await operations.getNodeInfo();
   * ```
   */
  getNodeInfo(alias?: string): Promise<unknown>;

  // ==================== User & Permission Management ====================

  /**
   * Lists all users in the Redshift cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of user information
   *
   * @example
   * ```typescript
   * const users = await operations.listUsers();
   * ```
   */
  listUsers(alias?: string): Promise<unknown>;

  /**
   * Lists all user groups in the Redshift cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of group information
   *
   * @example
   * ```typescript
   * const groups = await operations.listGroups();
   * ```
   */
  listGroups(alias?: string): Promise<unknown>;

  /**
   * Retrieves the groups that a specific user belongs to.
   *
   * @param username - The username to query
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of group names
   *
   * @example
   * ```typescript
   * const groups = await operations.getUserGroups('john_doe');
   * ```
   */
  getUserGroups(username: string, alias?: string): Promise<unknown>;

  // ==================== WLM (Workload Management) ====================

  /**
   * Retrieves the Workload Management (WLM) configuration.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to WLM configuration details
   *
   * @example
   * ```typescript
   * const wlmConfig = await operations.getWLMConfig();
   * ```
   */
  getWLMConfig(alias?: string): Promise<unknown>;

  /**
   * Retrieves the current state of WLM query queues.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to queue state information
   *
   * @example
   * ```typescript
   * const queueState = await operations.getWLMQueueState();
   * console.log(queueState.num_queued_queries);
   * ```
   */
  getWLMQueueState(alias?: string): Promise<unknown>;
}
