import { RdbOperations } from './mysql/RdbOperations';
import { MongoDbSpecificOperations } from './mongodb/MongoDbSpecificOperations';
import { RedisSpecificOperations } from './redis/RedisSpecificOperations';
import { RedshiftSpecificOperations } from './redshift/RedshiftSpecificOperations';
import { ElasticSearchSpecificOperations } from './elasticsearch/ElasticSearchSpecificOperations';
import { DynamoDbSpecificOperations } from './dynamodb/DynamoDbSpecificOperations';
import { KafkaSpecificOperations } from './kafka/KafkaSpecificOperations';
import { ToolHandlerMap } from '../handlers/types';

/**
 * Union type representing all possible database-specific operations.
 *
 * This discriminated union allows for type-safe handling of different database types,
 * where each database implementation provides its own set of specific operations.
 *
 * @remarks
 * When adding a new database type, add its operations type to this union.
 *
 * @example
 * ```typescript
 * function handleOperations(ops: DatabaseOperations): void {
 *   if ('executeQuery' in ops) {
 *     // Handle RDB operations
 *   } else if ('executeCommand' in ops) {
 *     // Handle Redis operations
 *   }
 * }
 * ```
 */
export type DatabaseOperations =
  | RdbOperations
  | MongoDbSpecificOperations
  | RedisSpecificOperations
  | RedshiftSpecificOperations
  | ElasticSearchSpecificOperations
  | DynamoDbSpecificOperations
  | KafkaSpecificOperations;

/**
 * Core interface that all database implementations must satisfy.
 *
 * This interface defines the contract for database connection lifecycle management
 * and operation handling. Each database implementation should extend this interface
 * to provide type-safe, database-specific functionality.
 *
 * @remarks
 * Implementations typically extend {@link BaseConnectionManager} which provides
 * common connection pooling and idle timeout functionality.
 *
 * @example
 * ```typescript
 * class MySqlDatabase implements Database {
 *   async connect(): Promise<void> {
 *     // Establish MySQL connection
 *   }
 *
 *   async disconnect(): Promise<void> {
 *     // Close MySQL connection
 *   }
 *
 *   getOperations(): RdbOperations {
 *     return new MySqlOperations(this.client);
 *   }
 *
 *   createToolHandlers(): ToolHandlerMap {
 *     return {
 *       executeQuery: this.handleQuery.bind(this),
 *       // ... other handlers
 *     };
 *   }
 * }
 * ```
 */
export interface Database {
  /**
   * Establishes a connection to the database.
   *
   * This method should initialize the database client and establish a network
   * connection. It should be idempotent - calling it multiple times should not
   * create multiple connections.
   *
   * @returns A promise that resolves when the connection is established
   * @throws {Error} If connection fails due to invalid credentials, network issues, etc.
   */
  connect(): Promise<void>;

  /**
   * Closes the database connection and releases associated resources.
   *
   * This method should gracefully close the connection and clean up any resources
   * such as connection pools, pending queries, or event listeners.
   *
   * @returns A promise that resolves when the connection is fully closed
   * @throws {Error} If disconnection encounters an error
   */
  disconnect(): Promise<void>;

  /**
   * Returns the database-specific operations handler.
   *
   * The operations object provides methods for interacting with the database,
   * such as executing queries, commands, or other database-specific actions.
   *
   * @returns The operations handler for this database type
   */
  getOperations(): DatabaseOperations;

  /**
   * Creates the tool handler map for MCP (Model Context Protocol) integration.
   *
   * Tool handlers map MCP tool names to their corresponding implementation functions.
   * Each handler receives tool arguments and returns results in the MCP-compatible format.
   *
   * @returns A map of tool names to their handler functions
   *
   * @example
   * ```typescript
   * const handlers = database.createToolHandlers();
   * const result = await handlers['executeQuery']({ sql: 'SELECT * FROM users' });
   * ```
   */
  createToolHandlers(): ToolHandlerMap;
}
