import { Tool } from '../types';
import { registerTools } from '../ToolRegistry';
import { DatabaseType } from '../../database/types';

/**
 * DynamoDB tool definitions for the DB Gateway MCP server.
 * Provides comprehensive AWS DynamoDB operations including:
 * - Table operations (list, describe, create, delete)
 * - Item operations (get, put, update, delete)
 * - Query and scan operations
 * - Batch operations (batch get, batch write)
 * - Transaction support (transact write items)
 *
 * @example
 * ```typescript
 * // Get an item
 * const item = await executeTool('dynamodb_get_item', {
 *   table_name: 'Users',
 *   key: { id: '123' }
 * });
 *
 * // Query items
 * const results = await executeTool('dynamodb_query', {
 *   table_name: 'Orders',
 *   key_condition_expression: 'userId = :userId',
 *   expression_attribute_values: { ':userId': 'user123' }
 * });
 * ```
 */
export const dynamodbToolDefinitions: readonly Tool[] = [
  // Table Operations
  {
    name: 'dynamodb_list_tables',
    description: 'List all tables in DynamoDB',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'dynamodb_describe_table',
    description: 'Get detailed information about a DynamoDB table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
      },
      required: ['table_name'],
    },
  },
  {
    name: 'dynamodb_create_table',
    description: 'Create a new DynamoDB table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table to create' },
        key_schema: {
          type: 'array',
          description:
            'Key schema (e.g., [{ attributeName: \'id\', keyType: \'HASH\' }] or [{ attributeName: \'pk\', keyType: \'HASH\' }, { attributeName: \'sk\', keyType: \'RANGE\' }])',
          items: {
            type: 'object',
            properties: {
              attributeName: { type: 'string' },
              keyType: { type: 'string', enum: ['HASH', 'RANGE'] },
            },
            required: ['attributeName', 'keyType'],
          },
        },
        attribute_definitions: {
          type: 'array',
          description:
            'Attribute definitions (e.g., [{ attributeName: \'id\', attributeType: \'S\' }])',
          items: {
            type: 'object',
            properties: {
              attributeName: { type: 'string' },
              attributeType: { type: 'string', enum: ['S', 'N', 'B'] },
            },
            required: ['attributeName', 'attributeType'],
          },
        },
        billing_mode: {
          type: 'string',
          enum: ['PROVISIONED', 'PAY_PER_REQUEST'],
          description: 'Billing mode (default: PAY_PER_REQUEST)',
        },
        provisioned_throughput: {
          type: 'object',
          description: 'Required if billing_mode is PROVISIONED',
          properties: {
            readCapacityUnits: { type: 'number' },
            writeCapacityUnits: { type: 'number' },
          },
        },
      },
      required: ['table_name', 'key_schema', 'attribute_definitions'],
    },
  },
  {
    name: 'dynamodb_delete_table',
    description:
      'Delete a DynamoDB table (WARNING: This permanently removes the table and all its data)',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table to delete' },
      },
      required: ['table_name'],
    },
  },

  // Item Operations
  {
    name: 'dynamodb_get_item',
    description: 'Get an item from a DynamoDB table by its primary key',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        key: {
          type: 'object',
          description:
            'Primary key of the item (e.g., { id: \'123\' } or { pk: \'USER#123\', sk: \'PROFILE\' })',
        },
      },
      required: ['table_name', 'key'],
    },
  },
  {
    name: 'dynamodb_put_item',
    description: 'Create or replace an item in a DynamoDB table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        item: {
          type: 'object',
          description: 'Item to put (must include primary key attributes)',
        },
      },
      required: ['table_name', 'item'],
    },
  },
  {
    name: 'dynamodb_update_item',
    description: 'Update an existing item in a DynamoDB table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        key: { type: 'object', description: 'Primary key of the item to update' },
        update_expression: {
          type: 'string',
          description: 'Update expression (e.g., \'SET #name = :name, #age = :age\')',
        },
        expression_attribute_values: {
          type: 'object',
          description: 'Values for the update expression (e.g., { \':name\': \'John\', \':age\': 30 })',
        },
        expression_attribute_names: {
          type: 'object',
          description: 'Attribute name placeholders (e.g., { \'#name\': \'name\', \'#age\': \'age\' })',
        },
      },
      required: ['table_name', 'key', 'update_expression'],
    },
  },
  {
    name: 'dynamodb_delete_item',
    description: 'Delete an item from a DynamoDB table',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        key: { type: 'object', description: 'Primary key of the item to delete' },
      },
      required: ['table_name', 'key'],
    },
  },

  // Query & Scan Operations
  {
    name: 'dynamodb_query',
    description: 'Query items from a DynamoDB table using key conditions',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        key_condition_expression: {
          type: 'string',
          description: 'Key condition expression (e.g., \'pk = :pk AND sk BEGINS_WITH :sk\')',
        },
        expression_attribute_values: {
          type: 'object',
          description:
            'Values for the expressions (e.g., { \':pk\': \'USER#123\', \':sk\': \'ORDER#\' })',
        },
        index_name: {
          type: 'string',
          description: 'Name of the secondary index to query (optional)',
        },
        filter_expression: {
          type: 'string',
          description: 'Filter expression to apply after query (optional)',
        },
        expression_attribute_names: {
          type: 'object',
          description: 'Attribute name placeholders (optional)',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of items to return (optional)',
        },
        scan_index_forward: {
          type: 'boolean',
          description: 'True for ascending, false for descending order (optional, default: true)',
        },
      },
      required: ['table_name', 'key_condition_expression', 'expression_attribute_values'],
    },
  },
  {
    name: 'dynamodb_scan',
    description: 'Scan all items in a DynamoDB table (use with caution on large tables)',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: { type: 'string', description: 'Name of the table' },
        filter_expression: {
          type: 'string',
          description: 'Filter expression to apply (optional)',
        },
        expression_attribute_values: {
          type: 'object',
          description: 'Values for the filter expression (optional)',
        },
        expression_attribute_names: {
          type: 'object',
          description: 'Attribute name placeholders (optional)',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of items to return (optional)',
        },
      },
      required: ['table_name'],
    },
  },

  // Batch Operations
  {
    name: 'dynamodb_batch_get_item',
    description: 'Get multiple items from one or more DynamoDB tables in a single request',
    inputSchema: {
      type: 'object',
      properties: {
        request_items: {
          type: 'object',
          description:
            'Map of table names to keys (e.g., { \'TableName\': { Keys: [{ id: \'1\' }, { id: \'2\' }] } })',
        },
      },
      required: ['request_items'],
    },
  },
  {
    name: 'dynamodb_batch_write_item',
    description: 'Put or delete multiple items in one or more DynamoDB tables',
    inputSchema: {
      type: 'object',
      properties: {
        request_items: {
          type: 'object',
          description: 'Map of table names to write requests (PutRequest or DeleteRequest)',
        },
      },
      required: ['request_items'],
    },
  },

  // Transaction Operations
  {
    name: 'dynamodb_transact_write_items',
    description:
      'Perform multiple Put, Update, Delete, or ConditionCheck operations atomically across one or more tables',
    inputSchema: {
      type: 'object',
      properties: {
        transact_items: {
          type: 'array',
          description:
            'Array of transact items. Each item should have exactly one of: Put, Update, Delete, or ConditionCheck',
          items: {
            type: 'object',
            properties: {
              Put: {
                type: 'object',
                properties: {
                  tableName: { type: 'string' },
                  item: { type: 'object' },
                },
              },
              Update: {
                type: 'object',
                properties: {
                  tableName: { type: 'string' },
                  key: { type: 'object' },
                  updateExpression: { type: 'string' },
                  expressionAttributeValues: { type: 'object' },
                  expressionAttributeNames: { type: 'object' },
                },
              },
              Delete: {
                type: 'object',
                properties: {
                  tableName: { type: 'string' },
                  key: { type: 'object' },
                },
              },
              ConditionCheck: {
                type: 'object',
                properties: {
                  tableName: { type: 'string' },
                  key: { type: 'object' },
                  conditionExpression: { type: 'string' },
                  expressionAttributeValues: { type: 'object' },
                  expressionAttributeNames: { type: 'object' },
                },
              },
            },
          },
        },
      },
      required: ['transact_items'],
    },
  },
];

/**
 * Register DynamoDB tools with the tool registry.
 * This makes all DynamoDB operations available through the MCP server.
 */
registerTools(DatabaseType.DynamoDB, dynamodbToolDefinitions);
