/**
 * Interface defining operations for relational database management.
 * Provides a common set of operations for MySQL, PostgreSQL, and other RDB systems.
 */
export interface RdbOperations {
  /**
   * Executes a raw SQL query on the specified database connection.
   *
   * @param query - The SQL query string to execute
   * @param alias - Optional connection alias. If not provided, uses the default connection
   * @param limit - Optional result limit to truncate large result sets
   * @returns Query results as an array of rows or a truncated result object
   * @throws {Error} When the connection alias is invalid or query execution fails
   *
   * @example
   * ```typescript
   * const results = await operations.executeQuery('SELECT * FROM users', 'mainDb', 100);
   * ```
   */
  executeQuery(query: string, alias?: string, limit?: number): Promise<unknown>;

  /**
   * Lists all tables in the current database.
   *
   * @param alias - Optional connection alias
   * @returns Array of table information objects
   * @throws {Error} When the connection alias is invalid
   */
  showTables(alias?: string): Promise<unknown>;

  /**
   * Retrieves the structure/schema information for a specific table.
   *
   * @param tableName - Name of the table to describe
   * @param alias - Optional connection alias
   * @returns Array of column information including names, types, and constraints
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  describeTable(tableName: string, alias?: string): Promise<unknown>;

  /**
   * Switches the active database for the connection.
   *
   * @param databaseName - Name of the database to switch to
   * @param alias - Optional connection alias
   * @returns Success message confirming database switch
   * @throws {Error} When the database doesn't exist or connection alias is invalid
   */
  useDatabase(databaseName: string, alias?: string): Promise<unknown>;

  /**
   * Lists all available databases on the server.
   *
   * @param alias - Optional connection alias
   * @returns Array of database names and metadata
   * @throws {Error} When the connection alias is invalid
   */
  listDatabases(alias?: string): Promise<unknown>;

  /**
   * Retrieves the complete schema definition for a table.
   *
   * @param tableName - Name of the table
   * @param alias - Optional connection alias
   * @returns Schema definition including CREATE statement or detailed column/constraint info
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  getSchema(tableName: string, alias?: string): Promise<unknown>;

  /**
   * Shows all currently running processes/queries on the database server.
   *
   * @param alias - Optional connection alias
   * @returns Array of active processes with details like query text, user, and duration
   * @throws {Error} When the connection alias is invalid
   */
  showProcessList(alias?: string): Promise<unknown>;

  /**
   * Analyzes and explains the execution plan for a given query.
   *
   * @param query - The SQL query to analyze
   * @param alias - Optional connection alias
   * @returns Query execution plan details including index usage and table scans
   * @throws {Error} When the query is invalid or connection alias is invalid
   */
  explainQuery(query: string, alias?: string): Promise<unknown>;

  /**
   * Lists all indexes defined on a specific table.
   *
   * @param tableName - Name of the table
   * @param alias - Optional connection alias
   * @returns Array of index definitions including columns and types
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  listIndexes(tableName: string, alias?: string): Promise<unknown>;

  /**
   * Retrieves statistics and metadata for database tables.
   *
   * @param tableName - Optional table name. If not provided, returns stats for all tables
   * @param alias - Optional connection alias
   * @returns Table statistics including row counts, sizes, and last update times
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  getTableStats(tableName?: string, alias?: string): Promise<unknown>;

  /**
   * Shows database server status variables.
   *
   * @param pattern - Optional pattern to filter status variables (uses LIKE matching)
   * @param alias - Optional connection alias
   * @returns Array of status variables with names and values
   * @throws {Error} When the connection alias is invalid
   */
  showStatus(pattern?: string, alias?: string): Promise<unknown>;

  /**
   * Shows database server configuration variables.
   *
   * @param pattern - Optional pattern to filter configuration variables (uses LIKE matching)
   * @param alias - Optional connection alias
   * @returns Array of configuration variables with names, values, and descriptions
   * @throws {Error} When the connection alias is invalid
   */
  showVariables(pattern?: string, alias?: string): Promise<unknown>;

  /**
   * Terminates a running database process/query.
   *
   * @param processId - The process ID to kill
   * @param alias - Optional connection alias
   * @returns Success/failure object with message
   * @throws {Error} When the connection alias is invalid or insufficient permissions
   */
  killProcess(processId: number, alias?: string): Promise<unknown>;

  /**
   * Lists all configured database connections with their status.
   *
   * @returns Array of connection objects including alias, host, status, and pool info
   */
  listConnections(): Promise<unknown>;

  /**
   * Retrieves complete schema definitions for all tables in the database.
   *
   * @param alias - Optional connection alias
   * @returns Array of table schemas with columns, constraints, and relationships
   * @throws {Error} When the connection alias is invalid
   */
  getAllSchemas(alias?: string): Promise<unknown>;

  /**
   * Gets foreign key relationships between tables in the database.
   *
   * @param alias - Optional connection alias
   * @returns Array of relationship objects showing table references and foreign keys
   * @throws {Error} When the connection alias is invalid
   */
  getTableRelationships(alias?: string): Promise<unknown>;

  /**
   * Gets all configured connection aliases.
   * Optional method for multi-connection support.
   *
   * @returns Array of connection alias strings
   */
  getAliases?(): string[];

  /**
   * Gets the default connection alias.
   * Optional method for multi-connection support.
   *
   * @returns Default alias string or null if none configured
   */
  getDefaultAlias?(): string | null;

  /**
   * Executes multiple SQL queries sequentially on a single connection.
   * Each query result is paired with its original query string.
   *
   * @param queries - Array of SQL query strings to execute
   * @param alias - Optional connection alias
   * @returns Array of objects containing query string and its result
   * @throws {Error} When the connection alias is invalid or any query execution fails
   */
  executeBatch(queries: string[], alias?: string): Promise<unknown>;
}
