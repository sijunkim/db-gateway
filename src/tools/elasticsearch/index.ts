import { Tool } from '../types';
import { registerTools, withConnectionAlias } from '../ToolRegistry';
import { DatabaseType } from '../../database/types';

/**
 * Elasticsearch/OpenSearch tool definitions for the DB Gateway MCP server.
 * Provides comprehensive Elasticsearch and OpenSearch operations including:
 * - Cluster operations (health, info)
 * - Index operations (list, get, create, delete, refresh, mapping, settings)
 * - Document operations (get, index, update, delete, bulk)
 * - Search operations (search, count, aggregate)
 * - Alias operations (list, create, delete)
 *
 * @example
 * ```typescript
 * // Search documents
 * const results = await executeTool('elasticsearch_search', {
 *   index_name: 'products',
 *   query: { match: { name: 'laptop' } },
 *   size: 10
 * });
 *
 * // Index a document
 * await executeTool('elasticsearch_index_document', {
 *   index_name: 'products',
 *   document: { name: 'MacBook Pro', price: 2000 },
 *   id: 'prod123'
 * });
 * ```
 */
export const elasticsearchToolDefinitions: readonly Tool[] = withConnectionAlias(
  [
  // Cluster Operations
  {
    name: 'elasticsearch_get_cluster_health',
    description: 'Get the health status of the ElasticSearch/OpenSearch cluster',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'elasticsearch_get_cluster_info',
    description: 'Get basic information about the ElasticSearch/OpenSearch cluster',
    inputSchema: { type: 'object', properties: {} },
  },

  // Index Operations (Read-only)
  {
    name: 'elasticsearch_list_indices',
    description: 'List all indices in the ElasticSearch/OpenSearch cluster',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'elasticsearch_get_index',
    description: 'Get detailed information about a specific index',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
      },
      required: ['index_name'],
    },
  },
  {
    name: 'elasticsearch_get_mapping',
    description: 'Get the mapping definition of an index',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
      },
      required: ['index_name'],
    },
  },
  {
    name: 'elasticsearch_get_index_settings',
    description: 'Get the settings of an index',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
      },
      required: ['index_name'],
    },
  },

  // Document Operations (Read-only)
  {
    name: 'elasticsearch_get_document',
    description: 'Get a document by its ID',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
        id: { type: 'string', description: 'Document ID' },
      },
      required: ['index_name', 'id'],
    },
  },

  // Search Operations
  {
    name: 'elasticsearch_search',
    description: 'Search for documents using Query DSL',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index to search' },
        query: {
          type: 'object',
          description:
            'Query DSL (e.g., { match: { field: \'value\' } } or { bool: { must: [...] } })',
        },
        from: { type: 'number', description: 'Offset for pagination (default: 0)' },
        size: { type: 'number', description: 'Number of results to return (default: 10)' },
        sort: {
          type: 'array',
          description: 'Sort order (e.g., [{ timestamp: \'desc\' }])',
        },
        _source: {
          type: ['array', 'boolean'],
          description: 'Fields to include in response, or false to exclude _source',
        },
      },
      required: ['index_name', 'query'],
    },
  },
  {
    name: 'elasticsearch_count',
    description: 'Count documents matching a query',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
        query: { type: 'object', description: 'Optional query to filter documents' },
      },
      required: ['index_name'],
    },
  },
  {
    name: 'elasticsearch_aggregate',
    description: 'Perform aggregations on documents',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
        aggregations: {
          type: 'object',
          description:
            'Aggregation definitions (e.g., { status_count: { terms: { field: \'status\' } } })',
        },
        query: {
          type: 'object',
          description: 'Optional query to filter documents before aggregation',
        },
      },
      required: ['index_name', 'aggregations'],
    },
  },

  // Alias Operations
  {
    name: 'elasticsearch_list_aliases',
    description: 'List all index aliases',
    inputSchema: { type: 'object', properties: {} },
  },

  // ==================== Write Operations ====================

  // Index Management (Write)
  {
    name: 'elasticsearch_create_index',
    description: 'Create a new index with optional settings and mappings',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index to create' },
        settings: {
          type: 'object',
          description:
            'Index settings (e.g., { number_of_shards: 1, number_of_replicas: 1 })',
        },
        mappings: {
          type: 'object',
          description:
            'Mapping definition (e.g., { properties: { field1: { type: \'text\' } } })',
        },
      },
      required: ['index_name'],
    },
  },
  {
    name: 'elasticsearch_delete_index',
    description:
      'Delete an index (WARNING: This permanently removes the index and all its data)',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index to delete' },
      },
      required: ['index_name'],
    },
  },
  {
    name: 'elasticsearch_refresh_index',
    description: 'Refresh an index to make recent changes searchable',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index to refresh' },
      },
      required: ['index_name'],
    },
  },

  // Document Operations (Write)
  {
    name: 'elasticsearch_index_document',
    description: 'Index (create or update) a document',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
        document: { type: 'object', description: 'Document body to index' },
        id: {
          type: 'string',
          description: 'Optional document ID (auto-generated if not provided)',
        },
      },
      required: ['index_name', 'document'],
    },
  },
  {
    name: 'elasticsearch_update_document',
    description: 'Partially update an existing document',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
        id: { type: 'string', description: 'Document ID to update' },
        doc: { type: 'object', description: 'Partial document with fields to update' },
      },
      required: ['index_name', 'id', 'doc'],
    },
  },
  {
    name: 'elasticsearch_delete_document',
    description: 'Delete a document by ID',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
        id: { type: 'string', description: 'Document ID to delete' },
      },
      required: ['index_name', 'id'],
    },
  },
  {
    name: 'elasticsearch_bulk',
    description: 'Perform bulk operations (index, update, delete) in a single request',
    inputSchema: {
      type: 'object',
      properties: {
        operations: {
          type: 'array',
          description:
            'Array of bulk operations (e.g., [{ index: { _index: \'test\', _id: \'1\' } }, { field: \'value\' }])',
        },
      },
      required: ['operations'],
    },
  },

  // Alias Operations (Write)
  {
    name: 'elasticsearch_create_alias',
    description: 'Create an alias for an index',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
        alias_name: { type: 'string', description: 'Name of the alias to create' },
      },
      required: ['index_name', 'alias_name'],
    },
  },
  {
    name: 'elasticsearch_delete_alias',
    description: 'Delete an alias from an index',
    inputSchema: {
      type: 'object',
      properties: {
        index_name: { type: 'string', description: 'Name of the index' },
        alias_name: { type: 'string', description: 'Name of the alias to delete' },
      },
      required: ['index_name', 'alias_name'],
    },
  },
  {
    name: 'elasticsearch_list_connections',
    description: 'List all configured Elasticsearch connections with their status (connected/disconnected)',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  ],
  'Elasticsearch connection alias — which configured cluster to talk to (optional, uses default if omitted). This is not an index alias; those are named alias_name.',
);

/**
 * Register ElasticSearch tools with the tool registry.
 * This makes all ElasticSearch/OpenSearch operations available through the MCP server.
 */
registerTools(DatabaseType.Elasticsearch, elasticsearchToolDefinitions);
