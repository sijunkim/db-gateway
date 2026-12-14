import { Pool, PoolConfig } from 'pg';
import { isReadOnly } from '../../security/readOnly';
import { runPgReadOnly } from '../pgReadOnly';
import { Database } from '../Database';
import { logger } from '../../utils/logger';
import { RedshiftSpecificOperations, RedshiftConnectionInfo } from './RedshiftSpecificOperations';
import { ToolHandlerMap } from '../../handlers/types';
import { createRedshiftToolHandlers } from '../../handlers/redshift/handlers';
import { registerDatabase } from '../DatabaseRegistry';
import { DatabaseType } from '../types';
import { getRedshiftConnections, RedshiftConnectionConfig } from '../../config/connectionString';

/** One identifier part: a plain name, or a double-quoted name with embedded quotes doubled. */
const REDSHIFT_IDENT_PART = '(?:[A-Za-z_][A-Za-z0-9_$]*|"(?:[^"]|"")+")';

/** `name`, `schema.name` or `db.schema.name`, each part as {@link REDSHIFT_IDENT_PART}. */
const REDSHIFT_IDENT = new RegExp(`^${REDSHIFT_IDENT_PART}(?:\\.${REDSHIFT_IDENT_PART}){0,2}$`);

/**
 * Checks a table or schema name before it is interpolated into SQL.
 *
 * @param value - The name as the caller gave it
 * @param label - Argument name for the error message
 * @returns The value, unchanged
 * @throws {Error} If the value is not a plain or double-quoted identifier path
 *
 * @remarks
 * These statements go through `pool.query(text)`, which pg sends with the simple
 * query protocol, so anything after a `;` in `table_name` ran as another statement.
 * The value is validated rather than rewritten: wrapping it in quotes would make
 * names case-sensitive and change which table an existing call resolves to.
 */
export function assertRedshiftIdentifier(value: string, label: string): string {
  if (!REDSHIFT_IDENT.test(value)) {
    throw new Error(
      `Invalid ${label}: '${value}'. Use a plain identifier (letters, digits, _ and $) or a double-quoted one, optionally schema-qualified.`,
    );
  }
  return value;
}

/**
 * Checks a value placed inside a single-quoted literal (S3 path, IAM role, region).
 *
 * @param value - The raw value
 * @param label - Argument name for the error message
 * @returns The value, unchanged
 * @throws {Error} If the value contains a quote or backslash
 *
 * @remarks
 * None of these values legitimately contains `'` or `\`, and refusing both keeps the
 * literal closed whether or not the server treats backslash as an escape.
 */
export function assertRedshiftLiteral(value: string, label: string): string {
  if (/['\\]/.test(value)) {
    throw new Error(`Invalid ${label}: quotes and backslashes are not allowed.`);
  }
  return value;
}

/**
 * Checks a COPY/UNLOAD delimiter: one character, or the tab escape `\t`.
 *
 * @param value - The delimiter as given
 * @returns The value, unchanged
 * @throws {Error} If it could close or escape the surrounding literal
 */
export function assertRedshiftDelimiter(value: string): string {
  if (value === '\\t' || (value.length === 1 && value !== "'" && value !== '\\')) {
    return value;
  }
  throw new Error("Invalid delimiter: use a single character (not ' or \\) or \\t for tab.");
}

/**
 * Checks an option against the values the tool schema allows.
 *
 * @param value - The value as given
 * @param allowed - Accepted values
 * @param label - Argument name for the error message
 * @returns The value, unchanged
 * @throws {Error} If it is not one of `allowed`
 *
 * @remarks
 * The MCP layer does not validate arguments against the tool's `inputSchema`, so an
 * enum in the schema is a hint to the agent, not a guarantee.
 */
function assertOneOf<T extends string>(value: string, allowed: readonly T[], label: string): T {
  if (!(allowed as readonly string[]).includes(value)) {
    throw new Error(`Invalid ${label}: '${value}'. Expected one of ${allowed.join(', ')}.`);
  }
  return value as T;
}

/**
 * RedshiftOperations class provides comprehensive Amazon Redshift data warehouse
 * management capabilities including SQL operations, schema management, S3 integration,
 * table maintenance, monitoring, and workload management.
 *
 * This class implements Database and RedshiftSpecificOperations interfaces,
 * supporting multiple named connections with automatic connection pool management.
 *
 * @class RedshiftOperations
 * @implements {Database}
 * @implements {RedshiftSpecificOperations}
 *
 * @example
 * ```typescript
 * // Single connection (default)
 * const operations = new RedshiftOperations();
 * await operations.connect();
 * const tables = await operations.showTables('public');
 *
 * // Multiple connections
 * const tables = await operations.showTables('public', 'production');
 * ```
 */
export class RedshiftOperations implements Database, RedshiftSpecificOperations {
  /**
   * Map of connection aliases to their Pool instances.
   * @private
   */
  private readonly pools: Map<string, Pool> = new Map();

  /**
   * Map of pending pool creation promises to prevent race conditions.
   * @private
   */
  private readonly pendingPools: Map<string, Promise<Pool>> = new Map();

  /**
   * Array of connection configurations.
   * @private
   */
  private readonly configs: RedshiftConnectionConfig[] = [];

  /**
   * The default connection alias to use when none is specified.
   * @private
   */
  private readonly defaultAlias: string | null = null;

  /**
   * Map of idle timers for each connection.
   * @private
   */
  private readonly idleTimers: Map<string, NodeJS.Timeout> = new Map();

  /**
   * Set of aliases currently undergoing health checks to prevent concurrent checks.
   * @private
   */
  private readonly healthCheckInProgress: Set<string> = new Set();

  /**
   * Creates a new RedshiftOperations instance.
   * Loads connection configurations from environment variables.
   */
  constructor() {
    this.configs = getRedshiftConnections();
    const defaultConfig = this.configs.find((c) => c.isDefault);
    this.defaultAlias = defaultConfig?.alias || this.configs[0]?.alias || null;
  }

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
  getAliases(): string[] {
    return this.configs.map((c) => c.alias);
  }

  /**
   * Lists all configured Redshift connections with their status.
   *
   * Performs actual health checks on existing connections to verify they are alive.
   * This ensures accurate connection status reporting even when connections have
   * silently died due to network issues or server-side timeouts.
   *
   * @returns A promise resolving to an array of connection information
   *
   * @example
   * ```typescript
   * const connections = await operations.listConnections();
   * connections.forEach(c => console.log(`${c.alias}: ${c.status}`));
   * ```
   */
  async listConnections(): Promise<RedshiftConnectionInfo[]> {
    const HEALTH_CHECK_TIMEOUT = 5000; // 5 seconds

    const results: RedshiftConnectionInfo[] = [];

    for (const config of this.configs) {
      const pool = this.pools.get(config.alias);
      let status: 'connected' | 'disconnected' | string = 'disconnected';

      if (pool) {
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

          await Promise.race([healthCheckPromise, timeoutPromise]);
          status = 'connected';
        } catch (error: unknown) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          status = `error: ${errorMessage}`;
        }
      }

      results.push({
        alias: config.alias,
        host: config.host,
        port: config.port,
        database: config.database,
        isDefault: config.alias === this.defaultAlias,
        isConnected: status === 'connected',
      });
    }

    return results;
  }

  /**
   * Establishes connection pools to all configured Redshift clusters.
   *
   * @returns A promise that resolves when all connections are established
   * @throws {Error} If connection fails
   *
   * @example
   * ```typescript
   * const redshift = new RedshiftOperations();
   * await redshift.connect();
   * ```
   */
  async connect(): Promise<void> {
    if (this.configs.length === 0) {
      logger.error('No Redshift connections configured.');
      return;
    }

    for (const config of this.configs) {
      try {
        const pool = await this.createPool(config);
        this.pools.set(config.alias, pool);
        logger.error(`Redshift [${config.alias}] connection established (${config.host}:${config.port}/${config.database})`);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error(`Failed to connect to Redshift [${config.alias}]:`, errorMessage);
        // Continue with other connections
      }
    }
  }

  /**
   * Disconnects from all Redshift clusters and releases resources.
   *
   * @returns A promise that resolves when all disconnections are complete
   */
  async disconnect(): Promise<void> {
    // Clear all idle timers
    for (const [alias, timer] of this.idleTimers.entries()) {
      clearTimeout(timer);
      this.idleTimers.delete(alias);
    }

    // Close all pools
    for (const [alias, pool] of this.pools.entries()) {
      try {
        await pool.end();
        logger.error(`Redshift [${alias}] disconnected.`);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : String(error);
        logger.error(`Error disconnecting Redshift [${alias}]:`, errorMessage);
      }
      this.pools.delete(alias);
    }
  }

  /**
   * Returns this instance as the operations implementation.
   *
   * @returns This RedshiftOperations instance
   */
  getOperations(): RedshiftSpecificOperations {
    return this;
  }

  /**
   * Creates and returns the tool handler map for Redshift operations.
   *
   * @returns The ToolHandlerMap for registering Redshift-specific handlers
   */
  createToolHandlers(): ToolHandlerMap {
    return createRedshiftToolHandlers(this);
  }

  /**
   * Clears the idle timer for a specific connection.
   *
   * @param alias - The connection alias
   * @private
   */
  private clearIdleTimer(alias: string): void {
    const timer = this.idleTimers.get(alias);
    if (timer) {
      clearTimeout(timer);
      this.idleTimers.delete(alias);
    }
  }

  /**
   * Resets the idle timer for a specific connection.
   *
   * @param alias - The connection alias
   * @private
   */
  private resetIdleTimer(alias: string): void {
    this.clearIdleTimer(alias);
    const config = this.configs.find((c) => c.alias === alias);
    const idleTimeout = config?.idleTimeout || 300000;

    const timer = setTimeout(async () => {
      const pool = this.pools.get(alias);
      if (pool) {
        logger.error(`Redshift [${alias}] connection pool idle timeout, closing pool...`);
        // Remove pool from map first to prevent race conditions
        this.pools.delete(alias);
        try {
          await pool.end();
          logger.error(`Redshift [${alias}] connection pool closed after idle timeout`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          logger.error(`Redshift [${alias}] error closing idle pool:`, message);
        }
      }
    }, idleTimeout);

    this.idleTimers.set(alias, timer);
  }

  /**
   * Gets the connection pool for the specified alias, ensuring it is healthy.
   * If no alias is provided, uses the default connection.
   * If the pool doesn't exist or is unhealthy, creates/recreates it.
   * Uses pendingPools to prevent race conditions when multiple requests
   * try to create/recreate pools simultaneously.
   *
   * @param alias - Optional connection alias
   * @returns Promise resolving to a healthy connection pool
   * @throws {Error} If no connection is configured or alias is unknown
   * @private
   */
  private async getPool(alias?: string): Promise<Pool> {
    const targetAlias = alias || this.defaultAlias;

    if (!targetAlias) {
      throw new Error('No Redshift connection configured.');
    }

    const config = this.configs.find((c) => c.alias === targetAlias);
    if (!config) {
      const available = this.configs.map((c) => c.alias).join(', ') || 'none';
      throw new Error(`Unknown Redshift alias: '${targetAlias}'. Available: ${available}`);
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
        logger.error(`Redshift [${targetAlias}] pool is unhealthy, recreating...`);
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
  private async recreatePool(alias: string, config: RedshiftConnectionConfig, oldPool?: Pool): Promise<Pool> {
    // Close the old pool if it exists
    if (oldPool) {
      try {
        await oldPool.end();
      } catch {
        // Ignore errors when closing unhealthy pool
      }
    }

    logger.error(`Redshift [${alias}]: creating new connection pool...`);
    const pool = await this.createPool(config);
    this.pools.set(alias, pool);
    logger.error(`Redshift [${alias}] connection established (${config.host}:${config.port}/${config.database})`);

    this.resetIdleTimer(alias);
    return pool;
  }

  /**
   * Creates a new Redshift connection pool with the given configuration.
   *
   * @param config - Redshift connection configuration
   * @returns Promise resolving to a new connection pool
   * @private
   */
  private async createPool(config: RedshiftConnectionConfig): Promise<Pool> {
    const poolConfig: PoolConfig = {
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      database: config.database,
      ssl: config.ssl,
      max: config.maxConnections || 5,
      idleTimeoutMillis: config.idleTimeout || 300000,
      connectionTimeoutMillis: config.connectionTimeout || 30000,
    };

    const pool = new Pool(poolConfig);

    // Register error event handler
    pool.on('error', (err) => {
      logger.error(`Redshift [${config.alias}] pool error:`, err.message);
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
      logger.error(`Redshift [${alias}] health check failed:`, message);
      return false;
    }
  }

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
  async executeQuery(query: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = isReadOnly() ? await runPgReadOnly(pool, query) : await pool.query(query);
    return result.rows;
  }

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
  async showTables(schema: string = 'public', alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(
      `
      SELECT tablename AS table_name, tableowner AS owner
      FROM pg_tables
      WHERE schemaname = $1
      ORDER BY tablename
    `,
      [schema],
    );
    return result.rows;
  }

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
  async describeTable(tableName: string, schema: string = 'public', alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(
      `
      SELECT
        column_name,
        data_type,
        character_maximum_length,
        numeric_precision,
        numeric_scale,
        is_nullable,
        column_default
      FROM information_schema.columns
      WHERE table_schema = $1 AND table_name = $2
      ORDER BY ordinal_position
    `,
      [schema, tableName],
    );
    return result.rows;
  }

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
  async useDatabase(databaseName: string, alias?: string): Promise<unknown> {
    const targetAlias = alias || this.defaultAlias;
    if (!targetAlias) {
      throw new Error('No Redshift connection configured.');
    }

    const config = this.configs.find((c) => c.alias === targetAlias);
    if (!config) {
      throw new Error(`Unknown Redshift alias: '${targetAlias}'`);
    }

    // Close existing pool for this alias
    const existingPool = this.pools.get(targetAlias);
    if (existingPool) {
      try {
        await existingPool.end();
      } catch {
        // Ignore cleanup errors
      }
      this.pools.delete(targetAlias);
    }

    // Update config and reconnect. On failure, restore the previous database: the pool
    // is recreated from this shared config, so a bad name left in place would break the
    // alias until restart.
    const previousDatabase = config.database;
    config.database = databaseName;
    try {
      await this.getPool(targetAlias);
    } catch (error) {
      config.database = previousDatabase;
      this.pools.delete(targetAlias);
      throw error;
    }

    return `Successfully switched to database: ${databaseName}`;
  }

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
  async getSchema(tableName: string, schema: string = 'public', alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    // Bound, not interpolated: this tool is allowed in read-only mode, and pg's simple
    // query protocol would run anything appended after a quote in table_name or schema.
    const result = await pool.query(
      'SELECT pg_catalog.pg_get_tabledef($1::regclass) AS create_statement',
      [`${schema}.${tableName}`],
    );
    return result.rows;
  }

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
  async listSchemas(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT nspname AS schema_name
      FROM pg_namespace
      WHERE nspname NOT LIKE 'pg_%'
        AND nspname != 'information_schema'
        AND nspname != 'catalog_history'
      ORDER BY nspname
    `);
    return result.rows;
  }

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
  async createSchema(schemaName: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    await pool.query(`CREATE SCHEMA IF NOT EXISTS "${schemaName.replace(/"/g, '""')}"`);
    return { success: true, message: `Schema '${schemaName}' created successfully` };
  }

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
  async dropSchema(schemaName: string, cascade: boolean = false, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const cascadeClause = cascade ? 'CASCADE' : 'RESTRICT';
    await pool.query(`DROP SCHEMA IF EXISTS "${schemaName.replace(/"/g, '""')}" ${cascadeClause}`);
    return { success: true, message: `Schema '${schemaName}' dropped successfully` };
  }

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
  async getTableDistStyle(tableName: string, schema: string = 'public', alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(
      `
      SELECT
        t.tablename,
        t.diststyle,
        CASE WHEN d.colname IS NOT NULL THEN d.colname ELSE NULL END AS distkey
      FROM svv_table_info t
      LEFT JOIN (
        SELECT schemaname, tablename, "column" AS colname
        FROM pg_table_def
        WHERE distkey = true
      ) d ON t.schema = d.schemaname AND t.table = d.tablename
      WHERE t.schema = $1 AND t.table = $2
    `,
      [schema, tableName],
    );
    return result.rows;
  }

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
  async getTableSortKeys(tableName: string, schema: string = 'public', alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(
      `
      SELECT
        "column" AS column_name,
        sortkey AS sort_key_position
      FROM pg_table_def
      WHERE schemaname = $1 AND tablename = $2 AND sortkey > 0
      ORDER BY sortkey
    `,
      [schema, tableName],
    );
    return result.rows;
  }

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
  async getTableEncoding(tableName: string, schema: string = 'public', alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(
      `
      SELECT
        "column" AS column_name,
        type AS data_type,
        encoding,
        distkey,
        sortkey
      FROM pg_table_def
      WHERE schemaname = $1 AND tablename = $2
      ORDER BY "column"
    `,
      [schema, tableName],
    );
    return result.rows;
  }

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
  async getTableConstraints(tableName: string, schema: string = 'public', alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(
      `
      SELECT
        tc.constraint_name,
        tc.constraint_type,
        kcu.column_name
      FROM information_schema.table_constraints tc
      JOIN information_schema.key_column_usage kcu
        ON tc.constraint_name = kcu.constraint_name
      WHERE tc.table_schema = $1 AND tc.table_name = $2
      ORDER BY tc.constraint_type, kcu.ordinal_position
    `,
      [schema, tableName],
    );
    return result.rows;
  }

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
  async copyFromS3(
    tableName: string,
    s3Path: string,
    iamRole: string,
    options?: {
      format?: 'CSV' | 'JSON' | 'PARQUET' | 'ORC' | 'AVRO';
      delimiter?: string;
      ignoreHeader?: number;
      region?: string;
      gzip?: boolean;
    },
    alias?: string,
  ): Promise<unknown> {
    const pool = await this.getPool(alias);

    const copyOptions: string[] = [];
    if (options?.format) {
      copyOptions.push(assertOneOf(options.format, ['CSV', 'JSON', 'PARQUET', 'ORC', 'AVRO'], 'format'));
    }
    if (options?.delimiter) copyOptions.push(`DELIMITER '${assertRedshiftDelimiter(options.delimiter)}'`);
    if (options?.ignoreHeader) {
      if (!Number.isInteger(options.ignoreHeader) || options.ignoreHeader < 0) {
        throw new Error('Invalid ignore_header: must be a non-negative integer.');
      }
      copyOptions.push(`IGNOREHEADER ${options.ignoreHeader}`);
    }
    if (options?.region) copyOptions.push(`REGION '${assertRedshiftLiteral(options.region, 'region')}'`);
    if (options?.gzip) copyOptions.push('GZIP');

    const query = `
      COPY ${assertRedshiftIdentifier(tableName, 'table_name')}
      FROM '${assertRedshiftLiteral(s3Path, 's3_path')}'
      IAM_ROLE '${assertRedshiftLiteral(iamRole, 'iam_role')}'
      ${copyOptions.join(' ')}
    `;

    await pool.query(query);
    return { success: true, message: `Data loaded from ${s3Path} to ${tableName}` };
  }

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
  async unloadToS3(
    query: string,
    s3Path: string,
    iamRole: string,
    options?: {
      format?: 'CSV' | 'JSON' | 'PARQUET';
      delimiter?: string;
      header?: boolean;
      parallel?: boolean;
      gzip?: boolean;
    },
    alias?: string,
  ): Promise<unknown> {
    const pool = await this.getPool(alias);

    const unloadOptions: string[] = [];
    if (options?.format) {
      unloadOptions.push(`FORMAT AS ${assertOneOf(options.format, ['CSV', 'JSON', 'PARQUET'], 'format')}`);
    }
    if (options?.delimiter) unloadOptions.push(`DELIMITER '${assertRedshiftDelimiter(options.delimiter)}'`);
    // The query is embedded in a literal with quotes doubled. A backslash before a quote
    // would re-escape it if the server treats backslash as an escape, so refuse it.
    if (query.includes('\\')) {
      throw new Error('Invalid query: backslashes are not allowed in an UNLOAD query.');
    }
    if (options?.header) unloadOptions.push('HEADER');
    if (options?.parallel === false) unloadOptions.push('PARALLEL OFF');
    if (options?.gzip) unloadOptions.push('GZIP');

    const unloadQuery = `
      UNLOAD ('${query.replace(/'/g, "''")}')
      TO '${assertRedshiftLiteral(s3Path, 's3_path')}'
      IAM_ROLE '${assertRedshiftLiteral(iamRole, 'iam_role')}'
      ${unloadOptions.join(' ')}
    `;

    await pool.query(unloadQuery);
    return { success: true, message: `Data unloaded to ${s3Path}` };
  }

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
  async vacuum(
    tableName?: string,
    options?: { full?: boolean; sort?: boolean; delete?: boolean; reindex?: boolean },
    alias?: string,
  ): Promise<unknown> {
    const pool = await this.getPool(alias);

    let vacuumType = '';
    if (options?.full) vacuumType = 'FULL';
    else if (options?.sort) vacuumType = 'SORT ONLY';
    else if (options?.delete) vacuumType = 'DELETE ONLY';
    else if (options?.reindex) vacuumType = 'REINDEX';

    const target = tableName ? assertRedshiftIdentifier(tableName, 'table_name') : '';
    await pool.query(`VACUUM ${vacuumType} ${target}`.trim());
    return {
      success: true,
      message: `VACUUM ${vacuumType} completed` + (tableName ? ` on ${tableName}` : ''),
    };
  }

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
  async analyze(tableName?: string, schema: string = 'public', alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const target = tableName
      ? `${assertRedshiftIdentifier(schema, 'schema')}.${assertRedshiftIdentifier(tableName, 'table_name')}`
      : '';
    await pool.query(`ANALYZE ${target}`.trim());
    return {
      success: true,
      message: `ANALYZE completed` + (tableName ? ` on ${schema}.${tableName}` : ''),
    };
  }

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
  async truncateTable(tableName: string, schema: string = 'public', alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    await pool.query(
      `TRUNCATE TABLE ${assertRedshiftIdentifier(schema, 'schema')}.${assertRedshiftIdentifier(tableName, 'table_name')}`,
    );
    return { success: true, message: `Table ${schema}.${tableName} truncated` };
  }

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
  async getRunningQueries(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        pid,
        user_name,
        starttime,
        query,
        DATEDIFF(seconds, starttime, GETDATE()) AS duration_seconds
      FROM stv_recents
      WHERE status = 'Running'
      ORDER BY starttime DESC
    `);
    return result.rows;
  }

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
  async getQueryHistory(limit: number = 100, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(
      `
      SELECT
        query AS query_id,
        userid,
        querytxt AS query_text,
        starttime,
        endtime,
        DATEDIFF(milliseconds, starttime, endtime) AS duration_ms,
        aborted
      FROM stl_query
      WHERE userid > 1
      ORDER BY starttime DESC
      LIMIT $1
    `,
      [limit],
    );
    return result.rows;
  }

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
  async getQueryPlan(queryId: number, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(
      `
      SELECT
        nodeid,
        parentid,
        plannode,
        info
      FROM stl_explain
      WHERE query = $1
      ORDER BY nodeid
    `,
      [queryId],
    );
    return result.rows;
  }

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
  async cancelQuery(pid: number, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    await pool.query(`SELECT pg_cancel_backend($1)`, [pid]);
    return { success: true, message: `Query with PID ${pid} cancellation requested` };
  }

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
  async getLocks(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        l.table_id,
        t.name AS table_name,
        l.lock_owner_pid AS pid,
        l.lock_mode,
        l.lock_status
      FROM svv_transactions l
      LEFT JOIN stv_tbl_perm t ON l.table_id = t.id
      WHERE l.lock_mode IS NOT NULL
      ORDER BY l.lock_owner_pid
    `);
    return result.rows;
  }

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
  async getTableStats(tableName: string, schema: string = 'public', alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(
      `
      SELECT
        "schema",
        "table",
        size AS size_mb,
        tbl_rows AS row_count,
        unsorted,
        stats_off,
        skew_rows
      FROM svv_table_info
      WHERE "schema" = $1 AND "table" = $2
    `,
      [schema, tableName],
    );
    return result.rows;
  }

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
  async getDiskUsage(tableName?: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);

    if (tableName) {
      const result = await pool.query(
        `
        SELECT
          "schema",
          "table",
          size AS size_mb,
          pct_used
        FROM svv_table_info
        WHERE "table" = $1
      `,
        [tableName],
      );
      return result.rows;
    }

    const result = await pool.query(`
      SELECT
        "schema",
        "table",
        size AS size_mb,
        pct_used
      FROM svv_table_info
      ORDER BY size DESC
      LIMIT 50
    `);
    return result.rows;
  }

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
  async getClusterInfo(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        current_database() AS database,
        current_user AS user,
        version() AS version
    `);
    return result.rows;
  }

  /**
   * Retrieves node-level information for the cluster.
   *
   * This method attempts multiple queries to retrieve node information,
   * falling back to alternative queries if certain system views are unavailable.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to node information or disk usage by table
   *
   * @example
   * ```typescript
   * const nodeInfo = await operations.getNodeInfo();
   * ```
   */
  async getNodeInfo(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);

    // Try SVV_DISKUSAGE first (works on both Provisioned and Serverless)
    try {
      const result = await pool.query(`
        SELECT
          owner AS schema_owner,
          name AS table_name,
          SUM(size) AS size_mb,
          SUM(tbl_rows) AS row_count
        FROM svv_diskusage
        WHERE name NOT LIKE 'stv_%'
        GROUP BY owner, name
        ORDER BY size_mb DESC
        LIMIT 20
      `);
      return {
        type: 'disk_usage_by_table',
        description: 'Top 20 tables by disk usage',
        data: result.rows,
      };
    } catch {
      // Fallback: try stv_partitions for Provisioned clusters
      try {
        const result = await pool.query(`
          SELECT
            node,
            is_diskfull,
            diskspace_used_mb,
            diskspace_free_mb
          FROM stv_partitions
          GROUP BY node, is_diskfull, diskspace_used_mb, diskspace_free_mb
          ORDER BY node
        `);
        return {
          type: 'node_partitions',
          description: 'Node disk space information',
          data: result.rows,
        };
      } catch {
        // Return cluster info as fallback
        return {
          type: 'info',
          message: 'Node information not available. This may be a Redshift Serverless cluster.',
          suggestion: 'Use redshift_get_cluster_info for basic cluster information.',
        };
      }
    }
  }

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
  async listUsers(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        usename AS username,
        usesysid AS user_id,
        usecreatedb AS can_create_db,
        usesuper AS is_superuser,
        valuntil AS password_valid_until
      FROM pg_user
      ORDER BY usename
    `);
    return result.rows;
  }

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
  async listGroups(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        groname AS group_name,
        grosysid AS group_id
      FROM pg_group
      ORDER BY groname
    `);
    return result.rows;
  }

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
  async getUserGroups(username: string, alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(
      `
      SELECT
        g.groname AS group_name
      FROM pg_group g
      JOIN pg_user u ON u.usesysid = ANY(g.grolist)
      WHERE u.usename = $1
      ORDER BY g.groname
    `,
      [username],
    );
    return result.rows;
  }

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
  async getWLMConfig(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        service_class,
        name,
        num_query_tasks,
        query_working_mem,
        max_execution_time,
        user_group_wild_card,
        query_group_wild_card
      FROM stv_wlm_service_class_config
      WHERE service_class > 4
      ORDER BY service_class
    `);
    return result.rows;
  }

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
  async getWLMQueueState(alias?: string): Promise<unknown> {
    const pool = await this.getPool(alias);
    const result = await pool.query(`
      SELECT
        service_class,
        num_queued_queries,
        num_executing_queries,
        num_executed_queries
      FROM stv_wlm_service_class_state
      WHERE service_class > 4
      ORDER BY service_class
    `);
    return result.rows;
  }
}

// Register Redshift database type
registerDatabase(DatabaseType.Redshift, RedshiftOperations);
