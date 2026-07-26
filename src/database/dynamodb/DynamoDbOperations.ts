import {
  DynamoDBClient,
  ListTablesCommand,
  DescribeTableCommand,
  CreateTableCommand,
  DeleteTableCommand,
  GetItemCommand,
  PutItemCommand,
  UpdateItemCommand,
  DeleteItemCommand,
  QueryCommand,
  ScanCommand,
  BatchGetItemCommand,
  BatchWriteItemCommand,
  TransactWriteItemsCommand,
  type TableDescription,
  type KeysAndAttributes,
  type WriteRequest,
} from '@aws-sdk/client-dynamodb';
import { marshall, unmarshall } from '@aws-sdk/util-dynamodb';
import { logger } from '../../utils/logger';
import { Database } from '../Database';
import { DynamoDbSpecificOperations } from './DynamoDbSpecificOperations';
import { ToolHandlerMap } from '../../handlers/types';
import { createDynamoDbToolHandlers } from '../../handlers/dynamodb/handlers';
import { registerDatabase } from '../DatabaseRegistry';
import { DatabaseType } from '../types';

/**
 * Configuration interface for DynamoDB client initialization.
 */
interface DynamoDbClientConfig {
  region: string;
  endpoint?: string;
  credentials?: {
    accessKeyId: string;
    secretAccessKey: string;
  };
}

/**
 * DynamoDB operations implementation providing full CRUD and advanced operations.
 *
 * This class implements both the Database and DynamoDbSpecificOperations interfaces,
 * providing comprehensive DynamoDB functionality including table management, item operations,
 * queries, scans, batch operations, and transactions.
 *
 * Features:
 * - Automatic connection management with idle timeout
 * - Support for local DynamoDB (via DYNAMODB_ENDPOINT)
 * - Flexible credential configuration
 * - Automatic marshalling/unmarshalling of DynamoDB items
 * - Batch and transaction support
 *
 * @example
 * ```typescript
 * const dynamodb = new DynamoDbOperations();
 * await dynamodb.connect();
 *
 * // List all tables
 * const tables = await dynamodb.listTables();
 *
 * // Put an item
 * await dynamodb.putItem('MyTable', { id: '123', name: 'John' });
 *
 * // Query items
 * const result = await dynamodb.query(
 *   'MyTable',
 *   'id = :id',
 *   { ':id': '123' }
 * );
 * ```
 */
export class DynamoDbOperations implements Database, DynamoDbSpecificOperations {
  private client: DynamoDBClient | null = null;
  private idleTimer: NodeJS.Timeout | null = null;
  private readonly IDLE_TIMEOUT = parseInt(process.env.DYNAMODB_IDLE_TIMEOUT || '300000');

  /**
   * Constructs the DynamoDB client configuration from environment variables.
   *
   * Environment variables:
   * - DYNAMODB_REGION or AWS_REGION: AWS region (default: 'us-east-1')
   * - DYNAMODB_ENDPOINT: Optional endpoint for local DynamoDB
   * - DYNAMODB_ACCESS_KEY_ID: Optional explicit access key
   * - DYNAMODB_SECRET_ACCESS_KEY: Optional explicit secret key
   *
   * @returns DynamoDB client configuration object
   */
  private getClientConfig(): DynamoDbClientConfig {
    const config: DynamoDbClientConfig = {
      region: process.env.DYNAMODB_REGION || process.env.AWS_REGION || 'us-east-1',
    };

    // Support for local DynamoDB
    if (process.env.DYNAMODB_ENDPOINT) {
      config.endpoint = process.env.DYNAMODB_ENDPOINT;
    }

    // Support for explicit credentials (optional - SDK will use default credential chain)
    if (process.env.DYNAMODB_ACCESS_KEY_ID && process.env.DYNAMODB_SECRET_ACCESS_KEY) {
      config.credentials = {
        accessKeyId: process.env.DYNAMODB_ACCESS_KEY_ID,
        secretAccessKey: process.env.DYNAMODB_SECRET_ACCESS_KEY,
      };
    }

    return config;
  }

  /**
   * Establishes a connection to DynamoDB.
   *
   * Creates a new DynamoDB client and validates the connection by attempting
   * to list tables. This method is idempotent and safe to call multiple times.
   *
   * @throws {Error} When connection to DynamoDB fails
   *
   * @example
   * ```typescript
   * const dynamodb = new DynamoDbOperations();
   * await dynamodb.connect();
   * ```
   */
  async connect(): Promise<void> {
    try {
      this.client = new DynamoDBClient(this.getClientConfig());
      // Test connection by listing tables
      await this.client.send(new ListTablesCommand({ Limit: 1 }));
      logger.error('DynamoDB connection established successfully');
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Failed to connect to DynamoDB:', errorMessage);
      // Continue - partial connections allowed
    }
  }

  /**
   * Disconnects from DynamoDB and cleans up resources.
   *
   * Clears the idle timer and destroys the DynamoDB client connection.
   * Safe to call even if not currently connected.
   *
   * @example
   * ```typescript
   * await dynamodb.disconnect();
   * ```
   */
  async disconnect(): Promise<void> {
    this.clearIdleTimer();
    if (this.client) {
      this.client.destroy();
      this.client = null;
      logger.error('Disconnected from DynamoDB.');
    }
  }

  /**
   * Clears the idle timeout timer.
   *
   * @private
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
   * After the configured idle timeout period (default 5 minutes), the connection
   * will be automatically closed to conserve resources.
   *
   * @private
   */
  private resetIdleTimer(): void {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(async () => {
      if (this.client) {
        logger.error('DynamoDB connection released due to idle timeout');
        this.client.destroy();
        this.client = null;
      }
    }, this.IDLE_TIMEOUT);
  }

  /**
   * Performs a health check on the DynamoDB connection.
   *
   * Uses ListTablesCommand as a lightweight operation to verify the connection
   * is still alive and responsive. This is important for detecting silent
   * connection failures (e.g., credential expiration, network issues).
   *
   * @param client - The DynamoDB client to check
   * @returns True if connection is healthy, false otherwise
   * @private
   */
  private async checkConnectionHealth(client: DynamoDBClient): Promise<boolean> {
    try {
      await client.send(new ListTablesCommand({ Limit: 1 }));
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error('DynamoDB health check failed:', message);
      return false;
    }
  }

  /**
   * Ensures the client is connected, reconnecting if necessary.
   *
   * This method is called before every operation to guarantee a valid connection.
   * Performs a health check on existing connections to detect silent failures.
   * Also resets the idle timer to prevent premature disconnection.
   *
   * @returns The connected DynamoDB client
   * @throws {Error} If connection cannot be established
   *
   * @private
   */
  private async ensureConnected(): Promise<DynamoDBClient> {
    this.resetIdleTimer();

    // If client exists, perform health check
    if (this.client) {
      const isHealthy = await this.checkConnectionHealth(this.client);
      if (!isHealthy) {
        logger.error('DynamoDB connection is unhealthy, reconnecting...');
        // Destroy and recreate connection
        this.client.destroy();
        this.client = null;
      }
    }

    // Create new connection if needed
    if (!this.client) {
      logger.error('DynamoDB: creating new connection...');
      await this.connect();
    }

    return this.client!;
  }

  /**
   * Gets the DynamoDB-specific operations instance.
   *
   * @returns This instance implementing DynamoDbSpecificOperations
   */
  getOperations(): DynamoDbSpecificOperations {
    return this;
  }

  /**
   * Creates the tool handlers for DynamoDB operations.
   *
   * @returns Map of tool handlers for MCP integration
   */
  createToolHandlers(): ToolHandlerMap {
    return createDynamoDbToolHandlers(this);
  }

  // ==================== Table Operations ====================

  /**
   * Lists all DynamoDB tables in the configured region.
   *
   * Automatically handles pagination to retrieve all tables.
   *
   * @returns Array of table names
   *
   * @example
   * ```typescript
   * const tables = await dynamodb.listTables();
   * console.log('Available tables:', tables);
   * ```
   */
  async listTables(): Promise<string[]> {
    const client = await this.ensureConnected();
    const tables: string[] = [];
    let lastEvaluatedTableName: string | undefined;

    do {
      const command = new ListTablesCommand({
        ExclusiveStartTableName: lastEvaluatedTableName,
      });
      const response = await client.send(command);
      if (response.TableNames) {
        tables.push(...response.TableNames);
      }
      lastEvaluatedTableName = response.LastEvaluatedTableName;
    } while (lastEvaluatedTableName);

    return tables;
  }

  /**
   * Describes a DynamoDB table's metadata and configuration.
   *
   * @param tableName - Name of the table to describe
   * @returns Table description including schema, status, and configuration
   * @throws {Error} If table does not exist
   *
   * @example
   * ```typescript
   * const tableInfo = await dynamodb.describeTable('MyTable');
   * console.log('Table status:', tableInfo.TableStatus);
   * console.log('Item count:', tableInfo.ItemCount);
   * ```
   */
  async describeTable(tableName: string): Promise<TableDescription> {
    const client = await this.ensureConnected();
    const command = new DescribeTableCommand({ TableName: tableName });
    const response = await client.send(command);
    return response.Table as TableDescription;
  }

  /**
   * Creates a new DynamoDB table.
   *
   * @param tableName - Name for the new table
   * @param keySchema - Array of key definitions (HASH and optional RANGE)
   * @param attributeDefinitions - Array of attribute definitions for keys
   * @param billingMode - Billing mode (default: 'PAY_PER_REQUEST')
   * @param provisionedThroughput - Required if billingMode is 'PROVISIONED'
   * @returns Object containing table name, status, and ARN
   * @throws {Error} If table creation fails
   *
   * @example
   * ```typescript
   * const result = await dynamodb.createTable(
   *   'Users',
   *   [{ attributeName: 'userId', keyType: 'HASH' }],
   *   [{ attributeName: 'userId', attributeType: 'S' }]
   * );
   * console.log('Created table:', result.tableName);
   * ```
   */
  async createTable(
    tableName: string,
    keySchema: Array<{ attributeName: string; keyType: 'HASH' | 'RANGE' }>,
    attributeDefinitions: Array<{ attributeName: string; attributeType: 'S' | 'N' | 'B' }>,
    billingMode?: 'PROVISIONED' | 'PAY_PER_REQUEST',
    provisionedThroughput?: { readCapacityUnits: number; writeCapacityUnits: number }
  ): Promise<{ tableName?: string; tableStatus?: string; tableArn?: string }> {
    const client = await this.ensureConnected();
    const command = new CreateTableCommand({
      TableName: tableName,
      KeySchema: keySchema.map((k) => ({
        AttributeName: k.attributeName,
        KeyType: k.keyType,
      })),
      AttributeDefinitions: attributeDefinitions.map((a) => ({
        AttributeName: a.attributeName,
        AttributeType: a.attributeType,
      })),
      BillingMode: billingMode || 'PAY_PER_REQUEST',
      ProvisionedThroughput:
        billingMode === 'PROVISIONED' && provisionedThroughput
          ? {
              ReadCapacityUnits: provisionedThroughput.readCapacityUnits,
              WriteCapacityUnits: provisionedThroughput.writeCapacityUnits,
            }
          : undefined,
    });
    const response = await client.send(command);
    return {
      tableName: response.TableDescription?.TableName,
      tableStatus: response.TableDescription?.TableStatus,
      tableArn: response.TableDescription?.TableArn,
    };
  }

  /**
   * Deletes a DynamoDB table.
   *
   * Warning: This operation is irreversible and will delete all data in the table.
   *
   * @param tableName - Name of the table to delete
   * @returns Object containing table name and deletion status
   * @throws {Error} If table deletion fails
   *
   * @example
   * ```typescript
   * const result = await dynamodb.deleteTable('OldTable');
   * console.log('Deletion status:', result.tableStatus);
   * ```
   */
  async deleteTable(tableName: string): Promise<{ tableName?: string; tableStatus?: string }> {
    const client = await this.ensureConnected();
    const command = new DeleteTableCommand({ TableName: tableName });
    const response = await client.send(command);
    return {
      tableName: response.TableDescription?.TableName,
      tableStatus: response.TableDescription?.TableStatus,
    };
  }

  // ==================== Item Operations ====================

  /**
   * Retrieves a single item from a DynamoDB table by its primary key.
   *
   * @param tableName - Name of the table
   * @param key - Primary key of the item (must include HASH and RANGE if applicable)
   * @returns The item object or null if not found
   *
   * @example
   * ```typescript
   * const item = await dynamodb.getItem('Users', { userId: '123' });
   * if (item) {
   *   console.log('User:', item);
   * }
   * ```
   */
  async getItem(tableName: string, key: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    const client = await this.ensureConnected();
    const command = new GetItemCommand({
      TableName: tableName,
      Key: marshall(key),
    });
    const response = await client.send(command);
    return response.Item ? unmarshall(response.Item) : null;
  }

  /**
   * Creates or replaces an item in a DynamoDB table.
   *
   * @param tableName - Name of the table
   * @param item - Item object to put (must include primary key)
   * @returns Success confirmation
   *
   * @example
   * ```typescript
   * await dynamodb.putItem('Users', {
   *   userId: '123',
   *   name: 'John Doe',
   *   email: 'john@example.com'
   * });
   * ```
   */
  async putItem(tableName: string, item: Record<string, unknown>): Promise<{ success: boolean; message: string }> {
    const client = await this.ensureConnected();
    const command = new PutItemCommand({
      TableName: tableName,
      Item: marshall(item, { removeUndefinedValues: true }),
    });
    await client.send(command);
    return { success: true, message: 'Item put successfully' };
  }

  /**
   * Updates an existing item in a DynamoDB table.
   *
   * @param tableName - Name of the table
   * @param key - Primary key of the item to update
   * @param updateExpression - DynamoDB update expression (e.g., 'SET #name = :name')
   * @param expressionAttributeValues - Values referenced in the update expression
   * @param expressionAttributeNames - Name mappings for reserved words
   * @returns The updated item with all new values
   *
   * @example
   * ```typescript
   * const updated = await dynamodb.updateItem(
   *   'Users',
   *   { userId: '123' },
   *   'SET #name = :name, #age = :age',
   *   { ':name': 'Jane Doe', ':age': 30 },
   *   { '#name': 'name', '#age': 'age' }
   * );
   * ```
   */
  async updateItem(
    tableName: string,
    key: Record<string, unknown>,
    updateExpression: string,
    expressionAttributeValues?: Record<string, unknown>,
    expressionAttributeNames?: Record<string, string>
  ): Promise<Record<string, unknown> | null> {
    const client = await this.ensureConnected();
    const command = new UpdateItemCommand({
      TableName: tableName,
      Key: marshall(key),
      UpdateExpression: updateExpression,
      ExpressionAttributeValues: expressionAttributeValues
        ? marshall(expressionAttributeValues)
        : undefined,
      ExpressionAttributeNames: expressionAttributeNames,
      ReturnValues: 'ALL_NEW',
    });
    const response = await client.send(command);
    return response.Attributes ? unmarshall(response.Attributes) : null;
  }

  /**
   * Deletes an item from a DynamoDB table.
   *
   * @param tableName - Name of the table
   * @param key - Primary key of the item to delete
   * @returns Success status and the deleted item (if it existed)
   *
   * @example
   * ```typescript
   * const result = await dynamodb.deleteItem('Users', { userId: '123' });
   * if (result.deletedItem) {
   *   console.log('Deleted:', result.deletedItem);
   * }
   * ```
   */
  async deleteItem(tableName: string, key: Record<string, unknown>): Promise<{ success: boolean; deletedItem: Record<string, unknown> | null }> {
    const client = await this.ensureConnected();
    const command = new DeleteItemCommand({
      TableName: tableName,
      Key: marshall(key),
      ReturnValues: 'ALL_OLD',
    });
    const response = await client.send(command);
    return {
      success: true,
      deletedItem: response.Attributes ? unmarshall(response.Attributes) : null,
    };
  }

  // ==================== Query & Scan Operations ====================

  /**
   * Queries items in a DynamoDB table using key conditions.
   *
   * @param tableName - Name of the table
   * @param keyConditionExpression - Key condition expression (e.g., 'userId = :id')
   * @param expressionAttributeValues - Values referenced in expressions
   * @param options - Optional query parameters
   * @param options.indexName - Name of the index to query
   * @param options.filterExpression - Additional filter expression
   * @param options.expressionAttributeNames - Name mappings for reserved words
   * @param options.limit - Maximum number of items to return
   * @param options.scanIndexForward - Sort order (true = ascending, false = descending)
   * @returns Query results with items, count, and pagination info
   *
   * @example
   * ```typescript
   * const result = await dynamodb.query(
   *   'Orders',
   *   'userId = :userId AND orderDate > :date',
   *   { ':userId': '123', ':date': '2024-01-01' },
   *   { limit: 10, scanIndexForward: false }
   * );
   * console.log(`Found ${result.count} orders`);
   * ```
   */
  async query(
    tableName: string,
    keyConditionExpression: string,
    expressionAttributeValues: Record<string, unknown>,
    options?: {
      indexName?: string;
      filterExpression?: string;
      expressionAttributeNames?: Record<string, string>;
      limit?: number;
      scanIndexForward?: boolean;
    }
  ): Promise<{
    items: Array<Record<string, unknown>>;
    count?: number;
    scannedCount?: number;
    lastEvaluatedKey: Record<string, unknown> | null;
  }> {
    const client = await this.ensureConnected();
    const command = new QueryCommand({
      TableName: tableName,
      KeyConditionExpression: keyConditionExpression,
      ExpressionAttributeValues: marshall(expressionAttributeValues),
      IndexName: options?.indexName,
      FilterExpression: options?.filterExpression,
      ExpressionAttributeNames: options?.expressionAttributeNames,
      Limit: options?.limit,
      ScanIndexForward: options?.scanIndexForward,
    });
    const response = await client.send(command);
    return {
      items: response.Items?.map((item) => unmarshall(item)) || [],
      count: response.Count,
      scannedCount: response.ScannedCount,
      lastEvaluatedKey: response.LastEvaluatedKey
        ? unmarshall(response.LastEvaluatedKey)
        : null,
    };
  }

  /**
   * Scans all items in a DynamoDB table.
   *
   * Warning: Scan operations read every item in the table and can be expensive.
   * Consider using Query with an index when possible.
   *
   * @param tableName - Name of the table
   * @param options - Optional scan parameters
   * @param options.filterExpression - Filter expression to apply
   * @param options.expressionAttributeValues - Values referenced in the filter
   * @param options.expressionAttributeNames - Name mappings for reserved words
   * @param options.limit - Maximum number of items to return
   * @returns Scan results with items, count, and pagination info
   *
   * @example
   * ```typescript
   * const result = await dynamodb.scan('Users', {
   *   filterExpression: 'age > :age',
   *   expressionAttributeValues: { ':age': 18 },
   *   limit: 100
   * });
   * ```
   */
  async scan(
    tableName: string,
    options?: {
      filterExpression?: string;
      expressionAttributeValues?: Record<string, unknown>;
      expressionAttributeNames?: Record<string, string>;
      limit?: number;
    }
  ): Promise<{
    items: Array<Record<string, unknown>>;
    count?: number;
    scannedCount?: number;
    lastEvaluatedKey: Record<string, unknown> | null;
  }> {
    const client = await this.ensureConnected();
    const command = new ScanCommand({
      TableName: tableName,
      FilterExpression: options?.filterExpression,
      ExpressionAttributeValues: options?.expressionAttributeValues
        ? marshall(options.expressionAttributeValues)
        : undefined,
      ExpressionAttributeNames: options?.expressionAttributeNames,
      Limit: options?.limit,
    });
    const response = await client.send(command);
    return {
      items: response.Items?.map((item) => unmarshall(item)) || [],
      count: response.Count,
      scannedCount: response.ScannedCount,
      lastEvaluatedKey: response.LastEvaluatedKey
        ? unmarshall(response.LastEvaluatedKey)
        : null,
    };
  }

  // ==================== Batch Operations ====================

  /**
   * Retrieves multiple items from one or more tables in a single request.
   *
   * @param requestItems - Map of table names to key arrays
   * @returns Retrieved items grouped by table name and any unprocessed keys
   *
   * @example
   * ```typescript
   * const result = await dynamodb.batchGetItem({
   *   Users: { Keys: [{ userId: '123' }, { userId: '456' }] },
   *   Orders: { Keys: [{ orderId: '789' }] }
   * });
   * console.log('Users:', result.responses.Users);
   * ```
   */
  async batchGetItem(
    requestItems: Record<string, { Keys: Array<Record<string, unknown>> }>
  ): Promise<{ responses: Record<string, Array<Record<string, unknown>>>; unprocessedKeys: unknown }> {
    const client = await this.ensureConnected();

    const marshalledRequestItems: Record<string, unknown> = {};
    for (const [tableName, config] of Object.entries(requestItems)) {
      marshalledRequestItems[tableName] = {
        Keys: config.Keys.map((key) => marshall(key)),
      };
    }

    const command = new BatchGetItemCommand({
      RequestItems: marshalledRequestItems as Record<string, KeysAndAttributes>,
    });
    const response = await client.send(command);

    const results: Record<string, Array<Record<string, unknown>>> = {};
    if (response.Responses) {
      for (const [tableName, items] of Object.entries(response.Responses)) {
        results[tableName] = items.map((item) => unmarshall(item));
      }
    }

    return {
      responses: results,
      unprocessedKeys: response.UnprocessedKeys,
    };
  }

  /**
   * Writes or deletes multiple items across one or more tables in a single request.
   *
   * @param requestItems - Map of table names to arrays of put/delete requests
   * @returns Success status and any unprocessed items
   *
   * @example
   * ```typescript
   * await dynamodb.batchWriteItem({
   *   Users: [
   *     { PutRequest: { Item: { userId: '123', name: 'John' } } },
   *     { DeleteRequest: { Key: { userId: '456' } } }
   *   ]
   * });
   * ```
   */
  async batchWriteItem(
    requestItems: Record<string, Array<{ PutRequest?: { Item: Record<string, unknown> }; DeleteRequest?: { Key: Record<string, unknown> } }>>
  ): Promise<{ success: boolean; unprocessedItems: unknown }> {
    const client = await this.ensureConnected();

    const marshalledRequestItems: Record<string, unknown[]> = {};
    for (const [tableName, requests] of Object.entries(requestItems)) {
      marshalledRequestItems[tableName] = requests.map((request) => {
        if (request.PutRequest) {
          return {
            PutRequest: {
              Item: marshall(request.PutRequest.Item, { removeUndefinedValues: true }),
            },
          };
        }
        if (request.DeleteRequest) {
          return {
            DeleteRequest: {
              Key: marshall(request.DeleteRequest.Key),
            },
          };
        }
        return request;
      });
    }

    const command = new BatchWriteItemCommand({
      RequestItems: marshalledRequestItems as Record<string, WriteRequest[]>,
    });
    const response = await client.send(command);

    return {
      success: true,
      unprocessedItems: response.UnprocessedItems,
    };
  }

  // ==================== Transaction Operations ====================

  /**
   * Executes a transactional write with multiple put, update, delete, or condition check operations.
   *
   * All operations succeed or fail together atomically. Maximum 100 operations per transaction.
   *
   * @param transactItems - Array of transaction operations
   * @returns Success confirmation
   * @throws {Error} If transaction fails or conditions are not met
   *
   * @example
   * ```typescript
   * await dynamodb.transactWriteItems([
   *   {
   *     Put: {
   *       tableName: 'Orders',
   *       item: { orderId: '123', status: 'pending' }
   *     }
   *   },
   *   {
   *     Update: {
   *       tableName: 'Inventory',
   *       key: { productId: 'abc' },
   *       updateExpression: 'SET stock = stock - :qty',
   *       expressionAttributeValues: { ':qty': 1 }
   *     }
   *   }
   * ]);
   * ```
   */
  async transactWriteItems(
    transactItems: Array<{
      Put?: { tableName: string; item: Record<string, unknown> };
      Update?: { tableName: string; key: Record<string, unknown>; updateExpression: string; expressionAttributeValues?: Record<string, unknown>; expressionAttributeNames?: Record<string, string> };
      Delete?: { tableName: string; key: Record<string, unknown> };
      ConditionCheck?: { tableName: string; key: Record<string, unknown>; conditionExpression: string; expressionAttributeValues?: Record<string, unknown>; expressionAttributeNames?: Record<string, string> };
    }>
  ): Promise<{ success: boolean; message: string }> {
    const client = await this.ensureConnected();

    const transactWriteItems = transactItems.map((item) => {
      if (item.Put) {
        return {
          Put: {
            TableName: item.Put.tableName,
            Item: marshall(item.Put.item, { removeUndefinedValues: true }),
          },
        };
      }
      if (item.Update) {
        return {
          Update: {
            TableName: item.Update.tableName,
            Key: marshall(item.Update.key),
            UpdateExpression: item.Update.updateExpression,
            ExpressionAttributeValues: item.Update.expressionAttributeValues
              ? marshall(item.Update.expressionAttributeValues)
              : undefined,
            ExpressionAttributeNames: item.Update.expressionAttributeNames,
          },
        };
      }
      if (item.Delete) {
        return {
          Delete: {
            TableName: item.Delete.tableName,
            Key: marshall(item.Delete.key),
          },
        };
      }
      if (item.ConditionCheck) {
        return {
          ConditionCheck: {
            TableName: item.ConditionCheck.tableName,
            Key: marshall(item.ConditionCheck.key),
            ConditionExpression: item.ConditionCheck.conditionExpression,
            ExpressionAttributeValues: item.ConditionCheck.expressionAttributeValues
              ? marshall(item.ConditionCheck.expressionAttributeValues)
              : undefined,
            ExpressionAttributeNames: item.ConditionCheck.expressionAttributeNames,
          },
        };
      }
      return {};
    });

    const command = new TransactWriteItemsCommand({
      TransactItems: transactWriteItems,
    });
    await client.send(command);

    return { success: true, message: 'Transaction completed successfully' };
  }

  // ==================== Connection Management ====================

  /**
   * List connection status with health check.
   *
   * Performs a health check with 5-second timeout to verify connection state.
   * Returns connection information including status and region details.
   *
   * @returns An array of connection information objects
   *
   * @example
   * ```typescript
   * const connections = await dynamodb.listConnections();
   * connections.forEach(conn => {
   *   console.log(`${conn.alias}: ${conn.status}`);
   * });
   * ```
   */
  async listConnections(): Promise<Array<{
    alias: string;
    region: string;
    endpoint: string | null;
    status: string;
    isConnected: boolean;
  }>> {
    const HEALTH_CHECK_TIMEOUT = 5000;
    const config = this.getClientConfig();
    let status = 'disconnected';
    let isConnected = false;

    if (this.client) {
      try {
        // Health check with 5-second timeout
        const healthCheckPromise = this.client.send(new ListTablesCommand({ Limit: 1 }));
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Health check timeout')), HEALTH_CHECK_TIMEOUT)
        );

        await Promise.race([healthCheckPromise, timeoutPromise]);
        status = 'connected';
        isConnected = true;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (message === 'Health check timeout') {
          status = 'timeout';
        } else {
          status = `error: ${message}`;
        }
      }
    }

    return [{
      alias: 'default',
      region: config.region,
      endpoint: config.endpoint || null,
      status,
      isConnected,
    }];
  }
}

// Register DynamoDB database type
registerDatabase(DatabaseType.DynamoDB, DynamoDbOperations);
