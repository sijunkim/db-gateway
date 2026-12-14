import { Pool, PoolConfig } from 'pg';
import { isReadOnly } from '../../security/readOnly';
import { runPgReadOnly } from '../pgReadOnly';
import { Database } from '../Database';
import { logger } from '../../utils/logger';
import { RdbOperations } from '../mysql/RdbOperations';
import { ToolHandlerMap } from '../../handlers/types';
import { createPostgreSqlToolHandlers } from '../../handlers/postgresql/handlers';
import { registerDatabase } from '../DatabaseRegistry';
import { DatabaseType } from '../types';
import { getPostgreSqlConnections, PostgreSqlConnectionConfig } from '../../config';

/**
 * PostgreSQL database operations implementation.
 * Provides complete PostgreSQL database management functionality including connection pooling,
 * query execution, schema inspection, and monitoring capabilities.
 *
 * @example
 * ```typescript
 * const postgres = new PostgreSqlOperations();
 * await postgres.connect();
 * const tables = await postgres.showTables();
 * await postgres.disconnect();
 * ```
 */
export class PostgreSqlOperations implements Database, RdbOperations {
  private readonly pools: Map<string, Pool> = new Map();
  private readonly pendingPools: Map<string, Promise<Pool>> = new Map();
  private readonly configs: PostgreSqlConnectionConfig[] = [];
  private readonly defaultAlias: string | null = null;
  private readonly idleTimers: Map<string, NodeJS.Timeout> = new Map();
  private readonly healthCheckInProgress: Set<string> = new Set();

  /**
   * Creates a new PostgreSqlOperations instance.
   * Initializes connection configurations and determines the default connection alias.
   */
  constructor() {
    this.configs = getPostgreSqlConnections();
    const defaultConfig = this.configs.find((c) => c.isDefault);
    this.defaultAlias = defaultConfig?.alias || this.configs[0]?.alias || null;
  }

  /**
   * Establishes connections to all configured PostgreSQL databases.
   * Creates connection pools for each configured database and tests connectivity.
   *
   * @throws {Error} When connection to any configured database fails
   */
  async connect(): Promise<void> {
    if (this.configs.length === 0) {
      logger.error('PostgreSQL: No connections configured');
      return;
    }

    for (const config of this.configs) {
      try {
        const pool = await this.createPool(config);
        this.pools.set(config.alias, pool);
        logger.error(`PostgreSQL [${config.alias}] connection pool established (${config.host}:${config.port}/${config.database})`);
      } catch (error: unknown) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error(`PostgreSQL [${config.alias}] failed to connect:`, errorMessage);
        // Continue with other connections - partial connections allowed
      }
    }
  }

  /**
   * Closes all PostgreSQL database connections and cleans up resources.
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
      logger.error(`PostgreSQL [${alias}] connection pool closed`);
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
   * @returns Map of tool handlers for PostgreSQL operations
   */
  createToolHandlers(): ToolHandlerMap {
    return createPostgreSqlToolHandlers(this);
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
   * @returns Promise resolving to a healthy PostgreSQL connection pool
   * @throws {Error} When no connection is configured or alias is unknown
   */
  private async getPool(alias?: string): Promise<Pool> {
    const targetAlias = alias || this.defaultAlias;

    if (!targetAlias) {
      throw new Error('No PostgreSQL connection configured');
    }

    const config = this.configs.find((c) => c.alias === targetAlias);
    if (!config) {
      const available = this.configs.map((c) => c.alias).join(', ') || 'none';
      throw new Error(`Unknown PostgreSQL alias: '${targetAlias}'. Available: ${available}`);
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
        logger.error(`PostgreSQL [${targetAlias}] pool is unhealthy, recreating...`);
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
  private async recreatePool(alias: string, config: PostgreSqlConnectionConfig, oldPool?: Pool): Promise<Pool> {
    // Close the old pool if it exists
    if (oldPool) {
      try {
        await oldPool.end();
      } catch {
        // Ignore errors when closing unhealthy pool
      }
    }

    logger.error(`PostgreSQL [${alias}]: creating new connection pool...`);
    const pool = await this.createPool(config);
    this.pools.set(alias, pool);
    logger.error(`PostgreSQL [${alias}] connection pool established (${config.host}:${config.port}/${config.database})`);

    this.resetIdleTimer(alias);
    return pool;
  }

  /**
   * Creates a new PostgreSQL connection pool with the given configuration.
   *
   * @param config - PostgreSQL connection configuration
   * @returns Promise resolving to a new connection pool
   * @private
   */
  private async createPool(config: PostgreSqlConnectionConfig): Promise<Pool> {
    const poolConfig: PoolConfig = {
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      ssl: config.ssl,
      max: config.connectionLimit || 10,
      idleTimeoutMillis: config.idleTimeout || 300000,
      connectionTimeoutMillis: 10000,
    };

    const pool = new Pool(poolConfig);

    // Register error event handler to prevent process crash on connection errors
    pool.on('error', (err) => {
      logger.error(`PostgreSQL [${config.alias}] pool error:`, err.message);
    });

    // Test connection
    const client = await pool.connect();
    await client.query('SELECT 1');
    client.release();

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
        const client = await pool.connect();
        try {
          await client.query('SELECT 1');
          return true;
        } finally {
          client.release();
        }
      })();

      const timeoutPromise = new Promise<boolean>((_, reject) => {
        setTimeout(() => reject(new Error('Health check timeout')), HEALTH_CHECK_TIMEOUT);
      });

      return await Promise.race([healthCheckPromise, timeoutPromise]);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`PostgreSQL [${alias}] health check failed:`, message);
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
        logger.error(`PostgreSQL [${alias}] connection pool idle timeout, closing pool...`);
        // Remove pool from map first to prevent race conditions
        this.pools.delete(alias);
        try {
          await pool.end();
          logger.error(`PostgreSQL [${alias}] connection pool closed after idle timeout`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          logger.error(`PostgreSQL [${alias}] error closing idle pool:`, message);
        }
      }
    }, idleTimeout);

    this.idleTimers.set(alias, timer);
  }

  // ==================== Query Operations ====================

  /**
   * Executes a raw SQL query on the specified PostgreSQL connection.
   *
   * @param query - The SQL query string to execute
   * @param alias - Optional connection alias
   * @param limit - Optional result limit to truncate large result sets
   * @returns Query results as an array of rows or a truncated result object
   * @throws {Error} When the connection alias is invalid or query execution fails
   */
  async executeQuery(query: string, alias?: string, limit?: number): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = isReadOnly() ? await runPgReadOnly(pool, query) : await pool.query(query);

    // Apply result limit if specified
    if (limit && result.rows.length > limit) {
      return {
        rows: result.rows.slice(0, limit),
        truncated: true,
        totalRows: result.rows.length,
        returnedRows: limit,
        message: `Result truncated: showing ${limit} of ${result.rows.length} rows. Use LIMIT clause in your query for better performance.`,
      };
    }

    return result.rows;
  }

  /**
   * Lists all tables in the current PostgreSQL database.
   *
   * @param alias - Optional connection alias
   * @returns Array of table information with names and owners
   * @throws {Error} When the connection alias is invalid
   */
  async showTables(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT tablename AS table_name, tableowner AS owner
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename
    `);
    return result.rows;
  }

  /**
   * Retrieves the structure/schema information for a specific PostgreSQL table.
   *
   * @param tableName - Name of the table to describe
   * @param alias - Optional connection alias
   * @returns Array of column information including names, types, and constraints
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  async describeTable(tableName: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        column_name,
        data_type,
        character_maximum_length,
        numeric_precision,
        numeric_scale,
        is_nullable,
        column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position
    `, [tableName]);
    return result.rows;
  }

  /**
   * Switches the active database for the PostgreSQL connection.
   * Note: PostgreSQL doesn't support USE DATABASE like MySQL, so this recreates the connection pool.
   *
   * @param databaseName - Name of the database to switch to
   * @param alias - Optional connection alias
   * @returns Success message confirming database switch
   * @throws {Error} When the database doesn't exist or connection alias is invalid
   */
  async useDatabase(databaseName: string, alias?: string): Promise<unknown> {
    // PostgreSQL doesn't support USE DATABASE like MySQL
    // Need to create a new connection to switch databases
    const targetAlias = alias || this.defaultAlias;
    if (!targetAlias) {
      throw new Error('No PostgreSQL connection configured');
    }

    const config = this.configs.find((c) => c.alias === targetAlias);
    if (!config) {
      throw new Error(`Unknown PostgreSQL alias: '${targetAlias}'`);
    }

    // Connect to the new database before touching anything. The pool is recreated from
    // this shared config, so updating it first and then failing (a misspelled name)
    // would break the alias until restart.
    const poolConfig: PoolConfig = {
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: databaseName,
      ssl: config.ssl,
      max: config.connectionLimit || 10,
      idleTimeoutMillis: config.idleTimeout || 300000,
      connectionTimeoutMillis: 10000,
    };

    const newPool = new Pool(poolConfig);
    try {
      const client = await newPool.connect();
      await client.query('SELECT 1');
      client.release();
    } catch (error) {
      await newPool.end().catch(() => undefined);
      throw error;
    }

    const existingPool = this.pools.get(targetAlias);
    config.database = databaseName;
    this.pools.set(targetAlias, newPool);
    if (existingPool) {
      await existingPool.end().catch(() => undefined);
    }
    return `Successfully switched to database: ${databaseName}`;
  }

  /**
   * Lists all available databases on the PostgreSQL server.
   *
   * @param alias - Optional connection alias
   * @returns Array of database names with encoding and template information
   * @throws {Error} When the connection alias is invalid
   */
  async listDatabases(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT datname AS database_name,
             pg_encoding_to_char(encoding) AS encoding,
             datistemplate AS is_template
      FROM pg_database
      WHERE datistemplate = false
      ORDER BY datname
    `);
    return result.rows;
  }

  /**
   * Retrieves the complete schema definition for a PostgreSQL table.
   *
   * @param tableName - Name of the table
   * @param alias - Optional connection alias
   * @returns Table schema with columns and constraints
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  async getSchema(tableName: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const columns = await pool.query(`
      SELECT
        column_name,
        data_type,
        character_maximum_length,
        is_nullable,
        column_default
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position
    `, [tableName]);

    const constraints = await pool.query(`
      SELECT
        tc.constraint_name,
        tc.constraint_type,
        kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
      WHERE tc.table_schema = 'public' AND tc.table_name = $1
    `, [tableName]);

    return {
      table_name: tableName,
      columns: columns.rows,
      constraints: constraints.rows,
    };
  }

  // ==================== Monitoring & Index Operations ====================

  /**
   * Shows all currently running processes/queries on the PostgreSQL server.
   *
   * @param alias - Optional connection alias
   * @returns Array of active processes with details like query text, user, and state
   * @throws {Error} When the connection alias is invalid
   */
  async showProcessList(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        pid,
        usename AS username,
        application_name,
        client_addr,
        state,
        query_start,
        state_change,
        wait_event_type,
        wait_event,
        LEFT(query, 500) AS query
      FROM pg_stat_activity
      WHERE pid != pg_backend_pid()
      ORDER BY query_start DESC NULLS LAST
    `);
    return result.rows;
  }

  /**
   * Analyzes and explains the execution plan for a given PostgreSQL query.
   *
   * @param query - The SQL query to analyze
   * @param alias - Optional connection alias
   * @returns Query execution plan in JSON format
   * @throws {Error} When the query is invalid or connection alias is invalid
   */
  async explainQuery(query: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const sql = `EXPLAIN (FORMAT JSON) ${query}`;
    const result = isReadOnly() ? await runPgReadOnly(pool, sql) : await pool.query(sql);
    return result.rows;
  }

  /**
   * Lists all indexes defined on a specific PostgreSQL table.
   *
   * @param tableName - Name of the table
   * @param alias - Optional connection alias
   * @returns Array of index definitions with names and definitions
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  async listIndexes(tableName: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        indexname AS index_name,
        indexdef AS index_definition,
        tablespace
      FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = $1
      ORDER BY indexname
    `, [tableName]);
    return result.rows;
  }

  /**
   * Retrieves statistics and metadata for PostgreSQL database tables.
   *
   * @param tableName - Optional table name. If not provided, returns stats for all tables
   * @param alias - Optional connection alias
   * @returns Table statistics including row counts, sizes, and vacuum/analyze times
   * @throws {Error} When the table doesn't exist or connection alias is invalid
   */
  async getTableStats(tableName?: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    let query = `
      SELECT
        schemaname AS schema_name,
        relname AS table_name,
        n_live_tup AS row_count,
        n_dead_tup AS dead_rows,
        pg_size_pretty(pg_relation_size(relid)) AS table_size,
        pg_size_pretty(pg_indexes_size(relid)) AS index_size,
        pg_size_pretty(pg_total_relation_size(relid)) AS total_size,
        last_vacuum,
        last_autovacuum,
        last_analyze,
        last_autoanalyze
      FROM pg_stat_user_tables
    `;
    if (tableName) {
      query += ` WHERE relname = $1`;
      const result = await pool.query(query, [tableName]);
      return result.rows;
    }
    query += ` ORDER BY pg_total_relation_size(relid) DESC`;
    const result = await pool.query(query);
    return result.rows;
  }

  /**
   * Shows PostgreSQL database server status information.
   *
   * @param pattern - Optional pattern (currently unused for PostgreSQL)
   * @param alias - Optional connection alias
   * @returns Array of database statistics including connections and transactions
   * @throws {Error} When the connection alias is invalid
   */
  async showStatus(_pattern?: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        'connections' AS category,
        numbackends AS value,
        'Active connections' AS description
      FROM pg_stat_database
      WHERE datname = current_database()
      UNION ALL
      SELECT
        'transactions_committed',
        xact_commit::text,
        'Transactions committed'
      FROM pg_stat_database
      WHERE datname = current_database()
      UNION ALL
      SELECT
        'transactions_rolled_back',
        xact_rollback::text,
        'Transactions rolled back'
      FROM pg_stat_database
      WHERE datname = current_database()
      UNION ALL
      SELECT
        'blocks_read',
        blks_read::text,
        'Disk blocks read'
      FROM pg_stat_database
      WHERE datname = current_database()
      UNION ALL
      SELECT
        'blocks_hit',
        blks_hit::text,
        'Buffer cache hits'
      FROM pg_stat_database
      WHERE datname = current_database()
    `);
    return result.rows;
  }

  /**
   * Shows PostgreSQL server configuration variables.
   *
   * @param pattern - Optional pattern to filter configuration variables (uses ILIKE matching)
   * @param alias - Optional connection alias
   * @returns Array of configuration variables with names, values, units, and descriptions
   * @throws {Error} When the connection alias is invalid
   */
  async showVariables(pattern?: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    let query = `
      SELECT name, setting, unit, short_desc
      FROM pg_settings
    `;
    if (pattern) {
      query += ` WHERE name ILIKE $1`;
      const result = await pool.query(query, [`%${pattern}%`]);
      return result.rows;
    }
    query += ` ORDER BY name LIMIT 100`;
    const result = await pool.query(query);
    return result.rows;
  }

  /**
   * Terminates a running PostgreSQL process/query.
   *
   * @param processId - The process ID to terminate
   * @param alias - Optional connection alias
   * @returns Success/failure object with message
   * @throws {Error} When the connection alias is invalid
   */
  async killProcess(processId: number, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`SELECT pg_terminate_backend($1)`, [processId]);
    const terminated = result.rows[0]?.pg_terminate_backend;
    if (terminated) {
      return { success: true, message: `Process ${processId} terminated successfully` };
    } else {
      return { success: false, message: `Process ${processId} could not be terminated (may not exist or already finished)` };
    }
  }

  // ==================== Connection Management ====================

  /**
   * Lists all configured PostgreSQL database connections with their status.
   *
   * @returns Array of connection objects including alias, host, status, and pool info
   */
  async listConnections(): Promise<unknown> {
    const HEALTH_CHECK_TIMEOUT = 5000; // 5 seconds

    const connections = [];

    for (const config of this.configs) {
      const pool = this.pools.get(config.alias);
      let status = 'disconnected';
      let poolInfo = null;

      if (pool) {
        try {
          // Test connection with timeout
          const healthCheckPromise = (async () => {
            const client = await pool.connect();
            try {
              await client.query('SELECT 1');
              return true;
            } finally {
              client.release();
            }
          })();

          const timeoutPromise = new Promise<boolean>((_, reject) => {
            setTimeout(() => reject(new Error('Health check timeout')), HEALTH_CHECK_TIMEOUT);
          });

          await Promise.race([healthCheckPromise, timeoutPromise]);
          status = 'connected';

          // Get pool info
          poolInfo = {
            totalCount: pool.totalCount,
            idleCount: pool.idleCount,
            waitingCount: pool.waitingCount,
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
        ssl: config.ssl ? 'enabled' : 'disabled',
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
   * All queries share the same client, so SET variables and temporary tables persist across queries.
   *
   * @param queries - Array of SQL query strings to execute
   * @param alias - Optional connection alias
   * @returns Array of objects containing query string and its result
   * @throws {Error} When the connection alias is invalid or any query execution fails
   */
  async executeBatch(queries: string[], alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const client = await pool.connect();
    const results: Array<{ query: string; result: unknown }> = [];

    try {
      for (const query of queries) {
        const result = await client.query(query);
        results.push({ query, result: result.rows });
      }
    } finally {
      client.release();
    }

    return results;
  }

  // ==================== Full Schema Retrieval ====================

  /**
   * Retrieves complete schema definitions for all tables in the PostgreSQL database.
   *
   * @param alias - Optional connection alias
   * @returns Array of table schemas with columns and constraints
   * @throws {Error} When the connection alias is invalid
   */
  async getAllSchemas(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);

    // Get all tables with their columns
    const tablesResult = await pool.query(`
      SELECT
        t.tablename AS table_name,
        array_agg(
          json_build_object(
            'column_name', c.column_name,
            'data_type', c.data_type,
            'is_nullable', c.is_nullable,
            'column_default', c.column_default
          ) ORDER BY c.ordinal_position
        ) AS columns
      FROM pg_tables t
      JOIN information_schema.columns c
        ON c.table_schema = 'public' AND c.table_name = t.tablename
      WHERE t.schemaname = 'public'
      GROUP BY t.tablename
      ORDER BY t.tablename
    `);

    // Get constraints for all tables
    const constraintsResult = await pool.query(`
      SELECT
        tc.table_name,
        tc.constraint_name,
        tc.constraint_type,
        kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      WHERE tc.table_schema = 'public'
      ORDER BY tc.table_name, tc.constraint_name
    `);

    // Group constraints by table
    interface ConstraintRow {
      table_name: string;
      constraint_name: string;
      constraint_type: string;
      column_name: string;
    }

    const constraintsByTable: Record<string, ConstraintRow[]> = {};
    for (const row of constraintsResult.rows as ConstraintRow[]) {
      if (!constraintsByTable[row.table_name]) {
        constraintsByTable[row.table_name] = [];
      }
      constraintsByTable[row.table_name].push(row);
    }

    interface TableRow {
      table_name: string;
      columns: unknown;
    }

    return (tablesResult.rows as TableRow[]).map((table) => ({
      table_name: table.table_name,
      columns: table.columns,
      constraints: constraintsByTable[table.table_name] || [],
    }));
  }

  /**
   * Gets foreign key relationships between tables in the PostgreSQL database.
   *
   * @param alias - Optional connection alias
   * @returns Array of relationship objects showing table references and foreign keys
   * @throws {Error} When the connection alias is invalid
   */
  async getTableRelationships(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);

    const result = await pool.query(`
      SELECT
        tc.table_name,
        kcu.column_name,
        ccu.table_name AS referenced_table,
        ccu.column_name AS referenced_column,
        tc.constraint_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage ccu
        ON ccu.constraint_name = tc.constraint_name
        AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
      ORDER BY tc.table_name, tc.constraint_name
    `);

    return result.rows;
  }
}

// Register PostgreSQL database type
registerDatabase(DatabaseType.PostgreSQL, PostgreSqlOperations);
