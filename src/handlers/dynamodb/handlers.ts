import { DynamoDbSpecificOperations } from '../../database/dynamodb/DynamoDbSpecificOperations';
import { hasProperty, hasStringProperty } from '../../utils/typeGuards';
import { ToolArguments, ToolHandlerMap } from '../types';

/**
 * Creates a map of DynamoDB tool handlers that handle various DynamoDB operations.
 *
 * This factory function generates handlers for DynamoDB-specific operations including:
 * - Table management (list, describe, create, delete)
 * - Item CRUD operations (get, put, update, delete)
 * - Query and scan operations with filtering
 * - Batch operations (batch get, batch write)
 * - Transaction operations
 *
 * @param operations - The DynamoDbSpecificOperations instance that provides DynamoDB functionality
 * @returns A map of tool names to their corresponding handler functions
 *
 * @example
 * ```typescript
 * const operations = new DynamoDbSpecificOperations(dynamoClient);
 * const handlers = createDynamoDbToolHandlers(operations);
 *
 * // Execute a handler
 * const result = await handlers.dynamodb_get_item({
 *   table_name: 'Users',
 *   key: { userId: { S: '12345' } }
 * });
 * ```
 */
export function createDynamoDbToolHandlers(operations: DynamoDbSpecificOperations): ToolHandlerMap {
  return {
    // Table Operations
    dynamodb_list_tables: () => operations.listTables(),

    dynamodb_describe_table: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      return operations.describeTable(args.table_name);
    },

    dynamodb_create_table: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      if (!hasProperty(args, 'key_schema') || !Array.isArray(args.key_schema)) {
        throw new Error('Argument \'key_schema\' must be an array.');
      }
      if (!hasProperty(args, 'attribute_definitions') || !Array.isArray(args.attribute_definitions)) {
        throw new Error('Argument \'attribute_definitions\' must be an array.');
      }
      return operations.createTable(
        args.table_name,
        args.key_schema as Array<{ attributeName: string; keyType: 'HASH' | 'RANGE' }>,
        args.attribute_definitions as Array<{ attributeName: string; attributeType: 'S' | 'N' | 'B' }>,
        hasStringProperty(args, 'billing_mode') ? (args.billing_mode as 'PROVISIONED' | 'PAY_PER_REQUEST') : undefined,
        hasProperty(args, 'provisioned_throughput') ? (args.provisioned_throughput as { readCapacityUnits: number; writeCapacityUnits: number }) : undefined,
      );
    },

    dynamodb_delete_table: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      return operations.deleteTable(args.table_name);
    },

    // Item Operations
    dynamodb_get_item: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      if (!hasProperty(args, 'key')) {
        throw new Error('Argument \'key\' is required.');
      }
      return operations.getItem(args.table_name, args.key as Record<string, unknown>);
    },

    dynamodb_put_item: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      if (!hasProperty(args, 'item')) {
        throw new Error('Argument \'item\' is required.');
      }
      return operations.putItem(args.table_name, args.item as Record<string, unknown>);
    },

    dynamodb_update_item: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      if (!hasProperty(args, 'key')) {
        throw new Error('Argument \'key\' is required.');
      }
      if (!hasStringProperty(args, 'update_expression')) {
        throw new Error('Argument \'update_expression\' must be a string.');
      }
      return operations.updateItem(
        args.table_name,
        args.key as Record<string, unknown>,
        args.update_expression,
        hasProperty(args, 'expression_attribute_values')
          ? (args.expression_attribute_values as Record<string, unknown>)
          : undefined,
        hasProperty(args, 'expression_attribute_names')
          ? (args.expression_attribute_names as Record<string, string>)
          : undefined,
      );
    },

    dynamodb_delete_item: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      if (!hasProperty(args, 'key')) {
        throw new Error('Argument \'key\' is required.');
      }
      return operations.deleteItem(args.table_name, args.key as Record<string, unknown>);
    },

    // Query & Scan Operations
    dynamodb_query: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      if (!hasStringProperty(args, 'key_condition_expression')) {
        throw new Error('Argument \'key_condition_expression\' must be a string.');
      }
      if (!hasProperty(args, 'expression_attribute_values')) {
        throw new Error('Argument \'expression_attribute_values\' is required.');
      }
      return operations.query(
        args.table_name,
        args.key_condition_expression,
        args.expression_attribute_values as Record<string, unknown>,
        {
          indexName: hasStringProperty(args, 'index_name') ? args.index_name : undefined,
          filterExpression: hasStringProperty(args, 'filter_expression') ? args.filter_expression : undefined,
          expressionAttributeNames: hasProperty(args, 'expression_attribute_names')
            ? (args.expression_attribute_names as Record<string, string>)
            : undefined,
          limit: hasProperty(args, 'limit') && typeof args.limit === 'number' ? args.limit : undefined,
          scanIndexForward: hasProperty(args, 'scan_index_forward') && typeof args.scan_index_forward === 'boolean'
            ? args.scan_index_forward
            : undefined,
        },
      );
    },

    dynamodb_scan: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'table_name')) {
        throw new Error('Argument \'table_name\' must be a string.');
      }
      return operations.scan(args.table_name, {
        filterExpression: hasStringProperty(args, 'filter_expression') ? args.filter_expression : undefined,
        expressionAttributeValues: hasProperty(args, 'expression_attribute_values')
          ? (args.expression_attribute_values as Record<string, unknown>)
          : undefined,
        expressionAttributeNames: hasProperty(args, 'expression_attribute_names')
          ? (args.expression_attribute_names as Record<string, string>)
          : undefined,
        limit: hasProperty(args, 'limit') && typeof args.limit === 'number' ? args.limit : undefined,
      });
    },

    // Batch Operations
    dynamodb_batch_get_item: (args: ToolArguments) => {
      if (!hasProperty(args, 'request_items')) {
        throw new Error('Argument \'request_items\' is required.');
      }
      return operations.batchGetItem(args.request_items as Record<string, { Keys: Array<Record<string, unknown>> }>);
    },

    dynamodb_batch_write_item: (args: ToolArguments) => {
      if (!hasProperty(args, 'request_items')) {
        throw new Error('Argument \'request_items\' is required.');
      }
      return operations.batchWriteItem(args.request_items as Record<string, Array<{ PutRequest?: { Item: Record<string, unknown> }; DeleteRequest?: { Key: Record<string, unknown> } }>>);
    },

    // Transaction Operations
    dynamodb_transact_write_items: (args: ToolArguments) => {
      if (!hasProperty(args, 'transact_items') || !Array.isArray(args.transact_items)) {
        throw new Error('Argument \'transact_items\' must be an array.');
      }
      return operations.transactWriteItems(args.transact_items as Array<{
        Put?: { tableName: string; item: Record<string, unknown> };
        Update?: { tableName: string; key: Record<string, unknown>; updateExpression: string; expressionAttributeValues?: Record<string, unknown>; expressionAttributeNames?: Record<string, string> };
        Delete?: { tableName: string; key: Record<string, unknown> };
        ConditionCheck?: { tableName: string; key: Record<string, unknown>; conditionExpression: string; expressionAttributeValues?: Record<string, unknown>; expressionAttributeNames?: Record<string, string> };
      }>);
    },
  };
}
