import { createPool, Pool, PoolOptions } from 'mysql2/promise';
import { isReadOnly } from '../../security/readOnly';
import { Database } from '../Database';
import { logger } from '../../utils/logger';
import { RdbOperations } from './RdbOperations';
import { ToolHandlerMap } from '../../handlers/types';
import { createMySqlToolHandlers } from '../../handlers/mysql/handlers';
import { registerDatabase } from '../DatabaseRegistry';
import { DatabaseType } from '../types';
import { getMySqlConnections, MySqlConnectionConfig } from '../../config';

/**
 * Quotes a MySQL identifier (table or database name) for interpolation.
 *
 * @param name - The identifier as the caller gave it
 * @returns The identifier wrapped in backticks, with embedded backticks doubled
 *
 * @remarks
 * Identifiers cannot be bound as `?` parameters, so they are interpolated. Without
 * doubling, a backtick in `table_name` closes the quote and the rest becomes SQL —
 * e.g. `SHOW INDEX FROM \`t\` WHERE <subquery>` from a read-only tool.
 */
export function quoteMySqlIdentifier(name: string): string {
  return `\`${name.replace(/`/g, '``')}\``;
}

/**
 * Quotes a value as a MySQL string literal, for the few statements that do not
 * accept `?` placeholders (`SHOW STATUS LIKE ...`, `SHOW VARIABLES LIKE ...`).
 *
 * @param value - The raw value
 * @returns A single-quoted literal that cannot be closed from inside
 *
 * @remarks
 * Escapes backslashes as well as quotes, so the literal stays closed whether or not
 * the server runs with `NO_BACKSLASH_ESCAPES`.
 */
function quoteMySqlString(value: string): string {
  return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

/**
 * MySQL database operations implementation.
 * Provides complete MySQL database management functionality including connection pooling,
 * query execution, schema inspection, and monitoring capabilities.
 *
 * @example
 * ```typescript
 * const mysql = new MySqlOperations();
 * await mysql.connect();
 * const tables = await mysql.showTables();
 * await mysql.disconnect();
 * ```
 */
export class MySqlOperations implements Database, RdbOperations {
  private readonly pools: Map<string, Pool> = new Map();
  private readonly pendingPools: Map<string, Promise<Pool>> = new Map();
  private readonly configs: MySqlConnectionConfig[] = [];
  private readonly defaultAlias: string | null = null;
  private readonly idleTimers: Map<string, NodeJS.Timeout> = new Map();
  private readonly healthCheckInProgress: Set<string> = new Set();

  /**
   * Creates a new MySqlOperations instance.
   * Initializes connection configurations and determines the default connection alias.
   */
  constructor() {
    this.configs = getMySqlConnections();
    const defaultConfig = this.configs.find((c) => c.isDefault);
    this.defaultAlias = defaultConfig?.alias || this.configs[0]?.alias || null;
  }

  /**
   * Establishes connections to all configured MySQL databases.
   * Creates connection pools for each configured database and tests connectivity.
   *
   * @throws {Error} When connection to any configured database fails
   */
  async connect(): Promise<void> {
    if (this.configs.length === 0) {
      logger.error('MySQL: No connections configured');
      return;
    }

    for (const config of this.configs) {
      try {
        const pool = await this.createPool(config);
        this.pools.set(config.alias, pool);
        logger.error(`MySQL [${config.alias}] connection pool established (${config.host}:${config.port}/${config.database})`);
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error(`MySQL [${config.alias}] failed to connect:`, errorMessage);
        // Continue with other connections - partial connections allowed
      }
    }
  }

  /**
   * Closes all MySQL database connections and cleans up resources.
   * Clears idle timers and gracefully shuts down all connection pools.
   */
  async disconnect(): Promise<void> {
    // Clear all idle timers
    for (const timer of this.idleTimers.values()) {
      clearTimeout(timer);
    }
    this.idleTimers.clear();

    // Close all pools
    for (const [alias, pool] of this.pools.entries()) {
      await pool.end();
      logger.error(`MySQL [${alias}] connection pool closed`);
    }
    this.pools.clear();
  }

  /**
   * Returns the RdbOperations interface implementation.
   *
   * @returns This instance as an RdbOperations interface
   */
  getOperations(): RdbOperations {
    return this;
  }

  /**
   * Creates tool handlers for MCP (Model Context Protocol) integration.
   *
   * @returns Map of tool handlers for MySQL operations
   */
  createToolHandlers(): ToolHandlerMap {
    return createMySqlToolHandlers(this);
  }

  /**
   * Gets all configured connection aliases.
   *
   * @returns Array of connection alias strings
   */
  getAliases(): string[] {
    return Array.from(this.pools.keys());
  }

  /**
   * Gets the default connection alias.
   *
   * @returns Default alias string or null if none configured
   */
  getDefaultAlias(): string | null {
    return this.defaultAlias;
  }

  /**
   * Retrieves a connection pool by alias, ensuring it is healthy.
   * If the pool doesn't exist or is unhealthy, creates/recreates it.
   * Uses pendingPools to prevent race conditions when multiple requests
   * try to create/recreate pools simultaneously.
   *
   * @param alias - Optional connection alias. Uses default if not provided
   * @returns Promise resolving to a healthy MySQL connection pool
   * @throws {Error} When no connection is configured or alias is unknown
   */
  private async getPool(alias?: string): Promise<Pool> {
    const targetAlias = alias || this.defaultAlias;

    if (!targetAlias) {
      throw new Error('No MySQL connection configured');
    }

    const config = this.configs.find((c) => c.alias === targetAlias);
    if (!config) {
      const available = this.configs.map((c) => c.alias).join(', ') || 'none';
      throw new Error(`Unknown MySQL alias: '${targetAlias}'. Available: ${available}`);
    }

    // 1. Check if pool creation/health check is already in progress (race condition prevention)
    const pendingPool = this.pendingPools.get(targetAlias);
    if (pendingPool) {
      return pendingPool;
    }

    // 2. Check existing pool and its health
    const existingPool = this.pools.get(targetAlias);
    if (existingPool) {
      // Prevent concurrent health checks for the same alias
      if (this.healthCheckInProgress.has(targetAlias)) {
        // Another request is already checking health, wait for pending pool
        const waitingPool = this.pendingPools.get(targetAlias);
        if (waitingPool) {
          return waitingPool;
        }
        // If no pending pool yet, return existing pool (will be checked by the other request)
        return existingPool;
      }

      this.healthCheckInProgress.add(targetAlias);
      try {
        const isHealthy = await this.checkPoolHealth(existingPool, targetAlias);
        if (isHealthy) {
          this.resetIdleTimer(targetAlias);
          return existingPool;
        }
        // Pool is unhealthy, will recreate below
        logger.error(`MySQL [${targetAlias}] pool is unhealthy, recreating...`);
      } finally {
        this.healthCheckInProgress.delete(targetAlias);
      }
    }

    // 3. Create new pool with Promise lock
    const poolPromise = this.recreatePool(targetAlias, config, existingPool);
    this.pendingPools.set(targetAlias, poolPromise);

    try {
      return await poolPromise;
    } finally {
      this.pendingPools.delete(targetAlias);
    }
  }

  /**
   * Recreates a pool, closing the old one if it exists.
   *
   * @param alias - Connection alias
   * @param config - Connection configuration
   * @param oldPool - Optional old pool to close
   * @returns Promise resolving to a new connection pool
   * @private
   */
  private async recreatePool(alias: string, config: MySqlConnectionConfig, oldPool?: Pool): Promise<Pool> {
    // Close the old pool if it exists
    if (oldPool) {
      try {
        await oldPool.end();
      } catch {
        // Ignore errors when closing unhealthy pool
      }
    }

    logger.error(`MySQL [${alias}]: creating new connection pool...`);
    const pool = await this.createPool(config);
    this.pools.set(alias, pool);
    logger.error(`MySQL [${alias}] connection pool established (${config.host}:${config.port}/${config.database})`);

    this.resetIdleTimer(alias);
    return pool;
  }

  /**
   * Creates a new MySQL connection pool with the given configuration.
   *
   * @param config - MySQL connection configuration
   * @returns Promise resolving to a new connection pool
   * @private
   */
  private async createPool(config: MySqlConnectionConfig): Promise<Pool> {
    const poolConfig: PoolOptions = {
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      connectionLimit: config.connectionLimit || 10,
      connectTimeout: config.connectTimeout || 10000,
      waitForConnections: true,
      queueLimit: 0,
      timezone: '+09:00',
      // caching_sha2_password (the MySQL 8 default) over a non-TLS connection needs
      // the server's RSA public key whenever the server's auth cache is cold — after
      // a restart or FLUSH PRIVILEGES. mysql2 3.26 stopped fetching it by default, so
      // those connections began to fail. This keeps the behavior of earlier releases.
      allowPublicKeyRetrieval: true,
    };

    const pool = createPool(poolConfig);

    // Register error event handler to prevent process crash on connection errors
    (pool as unknown as NodeJS.EventEmitter).on('error', (err: Error) => {
      logger.error(`MySQL [${config.alias}] pool error:`, err.message);
    });

    // Test connection
    const conn = await pool.getConnection();
    await conn.ping();
    conn.release();

    return pool;
  }

  /**
   * Checks if a pool is healthy by attempting a simple query with timeout.
   *
   * @param pool - The connection pool to check
   * @param alias - The connection alias for logging
   * @returns Promise resolving to true if healthy, false otherwise
   * @private
   */
  private async checkPoolHealth(pool: Pool, alias: string): Promise<boolean> {
    const HEALTH_CHECK_TIMEOUT = 5000; // 5 seconds

    try {
      const healthCheckPromise = (async () => {
        const conn = await pool.getConnection();
        try {
          await conn.ping();
          return true;
        } finally {
          conn.release();
        }
      })();

      const timeoutPromise = new Promise<boolean>((_, reject) => {
        setTimeout(() => reject(new Error('Health check timeout')), HEALTH_CHECK_TIMEOUT);
      });

      return await Promise.race([healthCheckPromise, timeoutPromise]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`MySQL [${alias}] health check failed:`, message);
      return false;
    }
  }
  /**
   * Resets the idle timeout timer for a connection pool.
   * Used to track connection inactivity and log warnings.
   *
   * @param alias - Connection alias to reset timer for
   */
  private resetIdleTimer(alias: string): void {
    const existingTimer = this.idleTimers.get(alias);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const config = this.configs.find((c) => c.alias === alias);
    const idleTimeout = config?.idleTimeout || 300000;

    const timer = setTimeout(async () => {
      const pool = this.pools.get(alias);
      if (pool) {
        logger.error(`MySQL [${alias}] connection pool idle timeout, closing pool...`);
        // Remove pool from map first to prevent race conditions
        this.pools.delete(alias);
        try {
          await pool.end();
          logger.error(`MySQL [${alias}] connection pool closed after idle timeout`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          logger.error(`MySQL [${alias}] error closing idle pool:`, message);
        }
      }
    }, idleTimeout);

    this.idleTimers.set(alias, timer);
  }

  // ==================== Query Operations ====================

  /**
   * Executes a raw SQL query on the specified MySQL connection.
   *
   * @param query - The SQL query string to execute
   * @param alias - Optional connection alias
   * @param limit - Optional result limit to truncate large result sets
   * @returns Query results as an array of rows or a truncated result object
   * @throws {Error} When the connection alias is invalid or query execution fails
   */
  async executeQuery(query: string, alias?: string, limit?: number): Promise<unknown> {
    const pool = await this.getPool(alias);
    const rows = isReadOnly() ? await this.runReadOnly(pool, query) : (await pool.execute(query))[0];

    // Apply result limit if specified
    if (limit && Array.isArray(rows) && rows.length > limit) {
      return {
        rows: rows.slice(0, limit),
        truncated: true,
        totalRows: rows.length,
        returnedRows: limit,
        message: `Result truncated: showing ${limit} of ${rows.length} rows. Use LIMIT clause in your query for better performance.`,
      };
    }

    return rows;
  }

  /**
   * Lists all tables in the current MySQL database.
   *
   * @param alias - Optional connection alias
   * @returns Array of table names
   * @throws {Error} When the connection alias is invalid
   */
  async showTables(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const [rows] = await pool.execute('SHOW TABLES');
    return rows;
  }

  /**
   * Retrieves the structure/schema information for a specific MySQL table.
   *
   * @param tableName - Name of the table to describe
   * @param alias - Optional connection alias
   * @returns Array of column information including names, types, and constraints
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  async describeTable(tableName: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const [rows] = await pool.execute(`DESCRIBE ${quoteMySqlIdentifier(tableName)}`);
    return rows;
  }

  /**
   * Switches the active database for the MySQL connection.
   *
   * @param databaseName - Name of the database to switch to
   * @param alias - Optional connection alias
   * @returns Success message confirming database switch
   * @throws {Error} When the database doesn't exist or connection alias is invalid
   */
  async useDatabase(databaseName: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    await pool.query(`USE ${quoteMySqlIdentifier(databaseName)}`);
    return `Successfully switched to database: ${databaseName}`;
  }

  /**
   * Lists all available databases on the MySQL server.
   *
   * @param alias - Optional connection alias
   * @returns Array of database names
   * @throws {Error} When the connection alias is invalid
   */
  async listDatabases(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const [rows] = await pool.execute('SHOW DATABASES');
    return rows;
  }

  /**
   * Retrieves the complete schema definition for a MySQL table.
   *
   * @param tableName - Name of the table
   * @param alias - Optional connection alias
   * @returns CREATE TABLE statement and schema information
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  async getSchema(tableName: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const [rows] = await pool.execute(`SHOW CREATE TABLE ${quoteMySqlIdentifier(tableName)}`);
    return rows;
  }

  // ==================== Monitoring & Index Operations ====================

  /**
   * Shows all currently running processes/queries on the MySQL server.
   *
   * @param alias - Optional connection alias
   * @returns Array of active processes with details like query text, user, and duration
   * @throws {Error} When the connection alias is invalid
   */
  async showProcessList(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const [rows] = await pool.execute('SHOW FULL PROCESSLIST');
    return rows;
  }

  /**
   * Analyzes and explains the execution plan for a given MySQL query.
   *
   * @param query - The SQL query to analyze
   * @param alias - Optional connection alias
   * @returns Query execution plan details including index usage and table scans
   * @throws {Error} When the query is invalid or connection alias is invalid
   */
  async explainQuery(query: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const sql = `EXPLAIN ${query}`;
    return isReadOnly() ? this.runReadOnly(pool, sql) : (await pool.execute(sql))[0];
  }

  /**
   * Runs one statement inside a read-only transaction on a dedicated connection.
   *
   * @param pool - Pool to borrow the connection from
   * @param sql - The statement, already checked by `checkReadOnlySql`
   * @returns The statement's rows
   *
   * @remarks
   * Used for free-form SQL in read-only mode. The lexical check cannot see what a
   * function call does, so `SELECT f()` with a stored function that writes would pass
   * it; inside `START TRANSACTION READ ONLY` the write fails instead.
   *
   * The transaction and the statement must share one connection — two `pool` calls
   * may land on different connections and leave the statement unprotected. The
   * statement goes through `execute` (a prepared statement), which MySQL limits to a
   * single statement. The transaction is always rolled back; if that fails, the
   * connection is destroyed rather than returned to the pool mid-transaction.
   */
  private async runReadOnly(pool: Pool, sql: string): Promise<unknown> {
    const conn = await pool.getConnection();
    let reusable = true;
    try {
      await conn.query('START TRANSACTION READ ONLY');
      const [rows] = await conn.execute(sql);
      return rows;
    } finally {
      try {
        await conn.query('ROLLBACK');
      } catch {
        reusable = false;
      }
      if (reusable) {
        conn.release();
      } else {
        conn.destroy();
      }
    }
  }

  /**
   * Lists all indexes defined on a specific MySQL table.
   *
   * @param tableName - Name of the table
   * @param alias - Optional connection alias
   * @returns Array of index definitions including columns and types
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  async listIndexes(tableName: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const [rows] = await pool.execute(`SHOW INDEX FROM ${quoteMySqlIdentifier(tableName)}`);
    return rows;
  }

  /**
   * Retrieves statistics and metadata for MySQL database tables.
   *
   * @param tableName - Optional table name. If not provided, returns stats for all tables
   * @param alias - Optional connection alias
   * @returns Table statistics including row counts, sizes, and last update times
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  async getTableStats(tableName?: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    let query = `
      SELECT
        TABLE_NAME as table_name,
        TABLE_ROWS as row_count,
        ROUND(DATA_LENGTH / 1024 / 1024, 2) as data_size_mb,
        ROUND(INDEX_LENGTH / 1024 / 1024, 2) as index_size_mb,
        ROUND((DATA_LENGTH + INDEX_LENGTH) / 1024 / 1024, 2) as total_size_mb,
        AUTO_INCREMENT as auto_increment,
        CREATE_TIME as created_at,
        UPDATE_TIME as updated_at
      FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
    `;
    const params: string[] = [];
    if (tableName) {
      query += ' AND TABLE_NAME = ?';
      params.push(tableName);
    }
    query += ' ORDER BY total_size_mb DESC';
    const [rows] = await pool.execute(query, params);
    return rows;
  }

  /**
   * Shows MySQL server status variables.
   *
   * @param pattern - Optional pattern to filter status variables (uses LIKE matching)
   * @param alias - Optional connection alias
   * @returns Array of status variables with names and values
   * @throws {Error} When the connection alias is invalid
   */
  async showStatus(pattern?: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const query = pattern ? `SHOW STATUS LIKE ${quoteMySqlString(pattern)}` : 'SHOW STATUS';
    const [rows] = await pool.execute(query);
    return rows;
  }

  /**
   * Shows MySQL server configuration variables.
   *
   * @param pattern - Optional pattern to filter configuration variables (uses LIKE matching)
   * @param alias - Optional connection alias
   * @returns Array of configuration variables with names and values
   * @throws {Error} When the connection alias is invalid
   */
  async showVariables(pattern?: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const query = pattern ? `SHOW VARIABLES LIKE ${quoteMySqlString(pattern)}` : 'SHOW VARIABLES';
    const [rows] = await pool.execute(query);
    return rows;
  }

  /**
   * Terminates a running MySQL process/query.
   *
   * @param processId - The process ID to kill
   * @param alias - Optional connection alias
   * @returns Success object with message
   * @throws {Error} When the connection alias is invalid or insufficient permissions
   */
  async killProcess(processId: number, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    await pool.execute(`KILL ${processId}`);
    return { success: true, message: `Process ${processId} killed successfully` };
  }

  // ==================== Connection Management ====================

  /**
   * Lists all configured MySQL database connections with their status.
   *
   * @returns Array of connection objects including alias, host, status, and pool info
   */
  async listConnections(): Promise<unknown> {
    const HEALTH_CHECK_TIMEOUT = 5000; // 5 seconds

    const connections: Array<{
      alias: string;
      host: string;
      port: number;
      database: string;
      user: string;
      isDefault: boolean;
      status: string;
      pool: { totalConnections: number; freeConnections: number; connectionQueue: number } | null;
    }> = [];

    for (const config of this.configs) {
      const pool = this.pools.get(config.alias);
      let status = 'disconnected';
      let poolInfo = null;

      if (pool) {
        try {
          // Test connection with timeout
          const healthCheckPromise = (async () => {
            const conn = await pool.getConnection();
            try {
              await conn.ping();
              return true;
            } finally {
              conn.release();
            }
          })();

          const timeoutPromise = new Promise<boolean>((_, reject) => {
            setTimeout(() => reject(new Error('Health check timeout')), HEALTH_CHECK_TIMEOUT);
          });

          await Promise.race([healthCheckPromise, timeoutPromise]);
          status = 'connected';

          // Get pool info (mysql2 pool has these properties)
          const poolObj = pool as unknown as {
            pool?: {
              _allConnections?: unknown[];
              _freeConnections?: unknown[];
              _connectionQueue?: unknown[];
            };
          };
          poolInfo = {
            totalConnections: poolObj.pool?._allConnections?.length ?? 0,
            freeConnections: poolObj.pool?._freeConnections?.length ?? 0,
            connectionQueue: poolObj.pool?._connectionQueue?.length ?? 0,
          };
        } catch (error: unknown) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          status = `error: ${errorMessage}`;
        }
      }

      connections.push({
        alias: config.alias,
        host: config.host,
        port: config.port,
        database: config.database,
        user: config.user,
        isDefault: config.alias === this.defaultAlias,
        status,
        pool: poolInfo,
      });
    }

    return connections;
  }

  // ==================== Batch Query Execution ====================

  /**
   * Executes multiple SQL queries sequentially on a single connection.
   * All queries share the same connection, so SET variables and temporary tables persist across queries.
   *
   * @param queries - Array of SQL query strings to execute
   * @param alias - Optional connection alias
   * @returns Array of objects containing query string and its result
   * @throws {Error} When the connection alias is invalid or any query execution fails
   */
  async executeBatch(queries: string[], alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const conn = await pool.getConnection();
    const results: Array<{ query: string; result: unknown }> = [];

    try {
      for (const query of queries) {
        const [rows] = await conn.execute(query);
        results.push({ query, result: rows });
      }
    } finally {
      conn.release();
    }

    return results;
  }

  // ==================== Full Schema Retrieval ====================

  /**
   * Retrieves complete schema definitions for all tables in the MySQL database.
   *
   * @param alias - Optional connection alias
   * @returns Array of table schemas with CREATE TABLE statements
   * @throws {Error} When the connection alias is invalid
   */
  async getAllSchemas(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);

    // Get all tables
    const [tables] = await pool.execute(`
      SELECT TABLE_NAME as table_name
      FROM information_schema.TABLES
      WHERE TABLE_SCHEMA = DATABASE()
      ORDER BY TABLE_NAME
    `);

    interface TableRow {
      table_name: string;
    }

    const schemas: Array<{ table_name: string; create_statement: string | undefined }> = [];
    for (const table of tables as TableRow[]) {
      const [createTable] = await pool.execute(`SHOW CREATE TABLE ${quoteMySqlIdentifier(table.table_name)}`);
      const createTableRows = createTable as Array<{ 'Create Table'?: string }>;
      schemas.push({
        table_name: table.table_name,
        create_statement: createTableRows[0]?.['Create Table'],
      });
    }

    return schemas;
  }

  /**
   * Gets foreign key relationships between tables in the MySQL database.
   *
   * @param alias - Optional connection alias
   * @returns Array of relationship objects showing table references and foreign keys
   * @throws {Error} When the connection alias is invalid
   */
  async getTableRelationships(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);

    const [relationships] = await pool.execute(`
      SELECT
        TABLE_NAME as table_name,
        COLUMN_NAME as column_name,
        CONSTRAINT_NAME as constraint_name,
        REFERENCED_TABLE_NAME as referenced_table,
        REFERENCED_COLUMN_NAME as referenced_column
      FROM information_schema.KEY_COLUMN_USAGE
      WHERE TABLE_SCHEMA = DATABASE()
        AND REFERENCED_TABLE_NAME IS NOT NULL
      ORDER BY TABLE_NAME, CONSTRAINT_NAME
    `);

    return relationships;
  }
}

// Register MySQL database type
registerDatabase(DatabaseType.MySQL, MySqlOperations);
