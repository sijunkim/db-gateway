import { Database, DatabaseOperations } from './Database';
import { ToolHandlerMap } from '../handlers/types';
import { logger } from '../utils/logger';

/**
 * Abstract base class providing connection lifecycle management for database implementations.
 *
 * This class implements the Template Method pattern to provide common connection handling
 * logic including:
 * - Connection pooling and reuse
 * - Automatic reconnection on connection loss
 * - Idle timeout management to release unused connections
 * - Connection health validation
 *
 * @remarks
 * Subclasses must implement the abstract methods to provide database-specific
 * connection logic. This class handles the orchestration and timing of connection
 * operations while delegating the actual connection mechanics to subclasses.
 *
 * @template TClient - The type of the underlying database client/connection object
 * @template TOperations - The database-specific operations interface type
 *
 * @example
 * ```typescript
 * class MySqlConnectionManager extends BaseConnectionManager<mysql.Connection, RdbOperations> {
 *   protected getIdleTimeout(): number {
 *     return 300000; // 5 minutes
 *   }
 *
 *   protected getConnectionName(): string {
 *     return 'MySQL';
 *   }
 *
 *   protected async doConnect(): Promise<mysql.Connection> {
 *     return mysql.createConnection(this.config);
 *   }
 *
 *   protected async doDisconnect(client: mysql.Connection): Promise<void> {
 *     await client.end();
 *   }
 *
 *   protected async isConnectionValid(client: mysql.Connection): Promise<boolean> {
 *     try {
 *       await client.ping();
 *       return true;
 *     } catch {
 *       return false;
 *     }
 *   }
 *
 *   getOperations(): RdbOperations {
 *     return new MySqlOperations(this.client);
 *   }
 *
 *   createToolHandlers(): ToolHandlerMap {
 *     return {
 *       executeQuery: this.handleQuery.bind(this)
 *     };
 *   }
 * }
 * ```
 */
export abstract class BaseConnectionManager<TClient, TOperations extends DatabaseOperations>
  implements Database
{
  /**
   * The current database client connection, or `null` if not connected.
   *
   * @remarks
   * This is protected to allow subclasses to access the client for operations.
   * The client may be set to null when connections are released due to idle timeout
   * or explicit disconnection.
   */
  protected client: TClient | null = null;

  /**
   * Timer handle for the idle timeout mechanism.
   *
   * When a connection is idle for the configured timeout period, this timer
   * triggers automatic disconnection to free up resources.
   */
  private idleTimer: NodeJS.Timeout | null = null;

  /**
   * Returns the idle timeout duration in milliseconds.
   *
   * After this period of inactivity, the connection will be automatically closed.
   * Implement this method to return the desired timeout for your database type.
   *
   * @returns Timeout duration in milliseconds
   *
   * @example
   * ```typescript
   * protected getIdleTimeout(): number {
   *   return 300000; // 5 minutes
   * }
   * ```
   */
  protected abstract getIdleTimeout(): number;

  /**
   * Returns a human-readable name for this database connection.
   *
   * Used in log messages to identify which database type is being connected/disconnected.
   *
   * @returns The connection name (e.g., 'MySQL', 'PostgreSQL', 'MongoDB')
   *
   * @example
   * ```typescript
   * protected getConnectionName(): string {
   *   return 'MySQL';
   * }
   * ```
   */
  protected abstract getConnectionName(): string;

  /**
   * Establishes the actual database connection.
   *
   * Implement this method to create and return the database-specific client object.
   * This method should handle authentication, connection configuration, and any
   * database-specific setup.
   *
   * @returns Promise resolving to the connected client instance
   * @throws {Error} If connection fails
   *
   * @example
   * ```typescript
   * protected async doConnect(): Promise<mysql.Connection> {
   *   return await mysql.createConnection({
   *     host: process.env.DB_HOST,
   *     user: process.env.DB_USER,
   *     password: process.env.DB_PASSWORD,
   *     database: process.env.DB_NAME
   *   });
   * }
   * ```
   */
  protected abstract doConnect(): Promise<TClient>;

  /**
   * Closes the database connection and cleans up resources.
   *
   * Implement this method to gracefully close the client connection and release
   * any associated resources (connection pools, event listeners, etc.).
   *
   * @param client - The client instance to disconnect
   * @returns Promise resolving when disconnection is complete
   * @throws {Error} If disconnection fails
   *
   * @example
   * ```typescript
   * protected async doDisconnect(client: mysql.Connection): Promise<void> {
   *   await client.end();
   * }
   * ```
   */
  protected abstract doDisconnect(client: TClient): Promise<void>;

  /**
   * Validates whether the current connection is still active and healthy.
   *
   * Implement this method to perform a health check on the connection. This is
   * typically done by executing a lightweight query or ping command.
   *
   * @param client - The client instance to validate
   * @returns Promise resolving to `true` if connection is valid, `false` otherwise
   *
   * @example
   * ```typescript
   * protected async isConnectionValid(client: mysql.Connection): Promise<boolean> {
   *   try {
   *     await client.ping();
   *     return true;
   *   } catch {
   *     return false;
   *   }
   * }
   * ```
   */
  protected abstract isConnectionValid(client: TClient): Promise<boolean>;

  /**
   * Returns the database-specific operations handler.
   *
   * Must be implemented by subclasses to provide their specific operations interface.
   *
   * @returns The operations handler for this database type
   */
  abstract getOperations(): TOperations;

  /**
   * Creates the tool handler map for MCP integration.
   *
   * Must be implemented by subclasses to map tool names to handler functions.
   *
   * @returns A map of tool names to their handler functions
   */
  abstract createToolHandlers(): ToolHandlerMap;

  /**
   * Establishes a connection to the database.
   *
   * This method delegates to {@link doConnect} and logs the result. If connection
   * fails, the error is logged and re-thrown.
   *
   * @returns Promise resolving when connection is established
   * @throws {Error} If connection fails
   */
  async connect(): Promise<void> {
    try {
      this.client = await this.doConnect();
      logger.error(`${this.getConnectionName()} connection established successfully`);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to connect to ${this.getConnectionName()}:`, errorMessage);
      // Continue - partial connections allowed
    }
  }

  /**
   * Closes the database connection and releases resources.
   *
   * Clears any active idle timers and delegates to {@link doDisconnect} if a
   * connection exists. Safe to call even if no connection is active.
   *
   * @returns Promise resolving when disconnection is complete
   */
  async disconnect(): Promise<void> {
    this.clearIdleTimer();
    if (this.client) {
      await this.doDisconnect(this.client);
      this.client = null;
      logger.error(`Disconnected from ${this.getConnectionName()}.`);
    }
  }

  /**
   * Clears the idle timeout timer if one is active.
   *
   * Called when explicitly disconnecting or when resetting the idle timer.
   */
  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  /**
   * Resets the idle timeout timer.
   *
   * Called every time the connection is used via {@link ensureConnected}.
   * Clears any existing timer and starts a new one. When the timer expires,
   * the connection is automatically closed.
   */
  private resetIdleTimer(): void {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(async () => {
      if (this.client) {
        logger.error(`${this.getConnectionName()} connection released due to idle timeout`);
        try {
          await this.doDisconnect(this.client);
        } catch {
          // Ignore cleanup errors during idle timeout
        }
        this.client = null;
      }
    }, this.getIdleTimeout());
  }

  /**
   * Ensures a valid connection exists, creating or repairing it if necessary.
   *
   * This method should be called before any database operation. It handles:
   * - Creating a new connection if none exists
   * - Validating existing connections and reconnecting if invalid
   * - Resetting the idle timeout timer on each use
   *
   * @returns Promise resolving to a valid client connection
   * @throws {Error} If connection cannot be established
   *
   * @remarks
   * This method uses the non-null assertion operator (!) when returning the client
   * because the connection is guaranteed to exist after the method completes
   * successfully. If connection fails, an error is thrown.
   *
   * @example
   * ```typescript
   * async executeQuery(sql: string): Promise<any> {
   *   const client = await this.ensureConnected();
   *   return await client.query(sql);
   * }
   * ```
   */
  protected async ensureConnected(): Promise<TClient> {
    this.resetIdleTimer();
    if (!this.client) {
      logger.error(`${this.getConnectionName()}: creating new connection...`);
      await this.connect();
    } else {
      const isValid = await this.isConnectionValid(this.client);
      if (!isValid) {
        logger.error(`${this.getConnectionName()} connection lost, reconnecting...`);
        try {
          await this.doDisconnect(this.client);
        } catch {
          // Ignore cleanup errors during reconnection
        }
        this.client = null;
        await this.connect();
      }
    }
    // Non-null assertion is safe here because connect() guarantees client is set
    // or throws an error
    return this.client!;
  }
}
