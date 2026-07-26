import type { TableDescription } from '@aws-sdk/client-dynamodb';

/**
 * DynamoDB-specific operations interface.
 *
 * This interface defines all operations specific to Amazon DynamoDB, including
 * table management, item operations, queries, scans, batch operations, and transactions.
 * It follows DynamoDB's API semantics and data model.
 *
 * @example
 * ```typescript
 * const ops: DynamoDbSpecificOperations = dynamoDbInstance.getOperations();
 * const tables = await ops.listTables();
 * const item = await ops.getItem('Users', { userId: '123' });
 * ```
 */
export interface DynamoDbSpecificOperations {
  // ==================== Table Operations ====================

  /**
   * Lists all DynamoDB tables in the configured region.
   *
   * @returns Promise resolving to an array of table names
   */
  listTables(): Promise<string[]>;

  /**
   * Describes a DynamoDB table's metadata and configuration.
   *
   * Returns comprehensive information about the table including:
   * - Schema (key attributes, indexes)
   * - Status (ACTIVE, CREATING, UPDATING, DELETING)
   * - Item count and table size
   * - Billing mode and provisioned throughput
   * - Stream configuration
   *
   * @param tableName - Name of the table to describe
   * @returns Promise resolving to the table description
   */
  describeTable(tableName: string): Promise<TableDescription>;

  /**
   * Creates a new DynamoDB table.
   *
   * @param tableName - Unique name for the new table
   * @param keySchema - Array of key attribute definitions (HASH and optional RANGE)
   * @param attributeDefinitions - Array of attribute type definitions for key attributes
   * @param billingMode - Billing mode: 'PAY_PER_REQUEST' (on-demand) or 'PROVISIONED' (default: 'PAY_PER_REQUEST')
   * @param provisionedThroughput - Required when billingMode is 'PROVISIONED'
   * @returns Promise resolving to an object with table name, status, and ARN
   */
  createTable(
    tableName: string,
    keySchema: Array<{ attributeName: string; keyType: 'HASH' | 'RANGE' }>,
    attributeDefinitions: Array<{ attributeName: string; attributeType: 'S' | 'N' | 'B' }>,
    billingMode?: 'PROVISIONED' | 'PAY_PER_REQUEST',
    provisionedThroughput?: { readCapacityUnits: number; writeCapacityUnits: number }
  ): Promise<{ tableName?: string; tableStatus?: string; tableArn?: string }>;

  /**
   * Deletes a DynamoDB table and all of its data.
   *
   * Warning: This operation is irreversible. All data in the table will be permanently deleted.
   *
   * @param tableName - Name of the table to delete
   * @returns Promise resolving to an object with table name and deletion status
   */
  deleteTable(tableName: string): Promise<{ tableName?: string; tableStatus?: string }>;

  // ==================== Item Operations ====================

  /**
   * Retrieves a single item from a table by its primary key.
   *
   * Uses strongly consistent reads by default. Returns null if item doesn't exist.
   *
   * @param tableName - Name of the table
   * @param key - Primary key object (must include both HASH and RANGE keys if applicable)
   * @returns Promise resolving to the item or null if not found
   */
  getItem(tableName: string, key: Record<string, unknown>): Promise<Record<string, unknown> | null>;

  /**
   * Creates a new item or replaces an existing item in a table.
   *
   * If an item with the same primary key exists, it will be completely replaced.
   * Use updateItem() for partial updates.
   *
   * @param tableName - Name of the table
   * @param item - Item object to store (must include all primary key attributes)
   * @returns Promise resolving to a success confirmation
   */
  putItem(tableName: string, item: Record<string, unknown>): Promise<{ success: boolean; message: string }>;

  /**
   * Updates an existing item's attributes using update expressions.
   *
   * Allows partial updates without replacing the entire item. Supports SET, REMOVE,
   * ADD, and DELETE actions in the update expression.
   *
   * @param tableName - Name of the table
   * @param key - Primary key of the item to update
   * @param updateExpression - DynamoDB update expression (e.g., 'SET #name = :name, #age = :age')
   * @param expressionAttributeValues - Map of placeholder values (e.g., {':name': 'John', ':age': 30})
   * @param expressionAttributeNames - Map of attribute name placeholders to avoid reserved words (e.g., {'#name': 'name'})
   * @returns Promise resolving to the updated item with all new attribute values
   */
  updateItem(
    tableName: string,
    key: Record<string, unknown>,
    updateExpression: string,
    expressionAttributeValues?: Record<string, unknown>,
    expressionAttributeNames?: Record<string, string>
  ): Promise<Record<string, unknown> | null>;

  /**
   * Deletes an item from a table.
   *
   * Returns the deleted item's attributes if it existed.
   *
   * @param tableName - Name of the table
   * @param key - Primary key of the item to delete
   * @returns Promise resolving to success status and the deleted item (if it existed)
   */
  deleteItem(tableName: string, key: Record<string, unknown>): Promise<{ success: boolean; deletedItem: Record<string, unknown> | null }>;

  // ==================== Query & Scan Operations ====================

  /**
   * Queries items in a table or index using key conditions.
   *
   * Query is the most efficient way to retrieve items in DynamoDB. It requires
   * a partition key value and can optionally filter on sort key ranges.
   *
   * @param tableName - Name of the table to query
   * @param keyConditionExpression - Key condition expression (e.g., 'userId = :id AND timestamp > :time')
   * @param expressionAttributeValues - Map of placeholder values used in expressions
   * @param options - Optional query parameters
   * @param options.indexName - Name of a secondary index to query
   * @param options.filterExpression - Additional filter expression applied after query
   * @param options.expressionAttributeNames - Attribute name placeholders
   * @param options.limit - Maximum number of items to return
   * @param options.scanIndexForward - Sort order: true for ascending, false for descending (default: true)
   * @returns Promise resolving to query results with items, counts, and pagination token
   */
  query(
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
  }>;

  /**
   * Scans the entire table or index, examining every item.
   *
   * Warning: Scan is expensive and slow for large tables. It reads every item
   * and can consume significant read capacity. Prefer query() when possible.
   * Use filterExpression to reduce returned data but note that filters are
   * applied after reading, so they don't reduce consumed capacity.
   *
   * @param tableName - Name of the table to scan
   * @param options - Optional scan parameters
   * @param options.filterExpression - Filter expression to apply to results
   * @param options.expressionAttributeValues - Map of placeholder values
   * @param options.expressionAttributeNames - Attribute name placeholders
   * @param options.limit - Maximum number of items to return
   * @returns Promise resolving to scan results with items, counts, and pagination token
   */
  scan(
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
  }>;

  // ==================== Batch Operations ====================

  /**
   * Retrieves multiple items from one or more tables in a single request.
   *
   * More efficient than multiple individual GetItem calls. Can retrieve up to
   * 100 items or 16 MB of data in one request. Returns unprocessed keys if
   * the batch is too large or throttled.
   *
   * @param requestItems - Map of table names to arrays of keys to retrieve
   * @returns Promise resolving to items grouped by table and any unprocessed keys
   */
  batchGetItem(
    requestItems: Record<string, { Keys: Array<Record<string, unknown>> }>
  ): Promise<{ responses: Record<string, Array<Record<string, unknown>>>; unprocessedKeys: unknown }>;

  /**
   * Writes or deletes multiple items across one or more tables in a single request.
   *
   * Can contain up to 25 put or delete operations. More efficient than individual
   * writes. Returns unprocessed items if the batch is too large or throttled.
   * Note: This is not a transaction - operations are not atomic.
   *
   * @param requestItems - Map of table names to arrays of put/delete requests
   * @returns Promise resolving to success status and any unprocessed items
   */
  batchWriteItem(
    requestItems: Record<string, Array<{ PutRequest?: { Item: Record<string, unknown> }; DeleteRequest?: { Key: Record<string, unknown> } }>>
  ): Promise<{ success: boolean; unprocessedItems: unknown }>;

  // ==================== Transaction Operations ====================

  /**
   * Executes a coordinated, all-or-nothing write operation across multiple items and tables.
   *
   * Supports up to 100 operations (Put, Update, Delete, ConditionCheck) that
   * succeed or fail together atomically. Useful for maintaining data consistency
   * across related items. All operations must be on tables in the same region.
   *
   * @param transactItems - Array of transaction operations to execute atomically
   * @returns Promise resolving to success confirmation
   * @throws {Error} If transaction fails, including condition check failures
   */
  transactWriteItems(
    transactItems: Array<{
      Put?: { tableName: string; item: Record<string, unknown> };
      Update?: { tableName: string; key: Record<string, unknown>; updateExpression: string; expressionAttributeValues?: Record<string, unknown>; expressionAttributeNames?: Record<string, string> };
      Delete?: { tableName: string; key: Record<string, unknown> };
      ConditionCheck?: { tableName: string; key: Record<string, unknown>; conditionExpression: string; expressionAttributeValues?: Record<string, unknown>; expressionAttributeNames?: Record<string, string> };
    }>
  ): Promise<{ success: boolean; message: string }>;
}
