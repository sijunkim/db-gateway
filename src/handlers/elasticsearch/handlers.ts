import { ElasticSearchSpecificOperations } from '../../database/elasticsearch/ElasticSearchSpecificOperations';
import { hasProperty, hasStringProperty } from '../../utils/typeGuards';
import { getAlias, ToolArguments, ToolHandlerMap } from '../types';

/**
 * Creates a map of Elasticsearch tool handlers that handle various Elasticsearch operations.
 *
 * This factory function generates handlers for Elasticsearch-specific operations including:
 * - Connection management (list connections)
 * - Cluster operations (health, info)
 * - Index management (list, get, create, delete, refresh, settings, mappings)
 * - Document operations (get, index, update, delete, bulk)
 * - Search operations (search, count, aggregate)
 * - Alias management (list, create, delete)
 *
 * All handlers support an optional `alias` parameter to specify which Elasticsearch
 * connection to use when multiple connections are configured.
 *
 * @param operations - The ElasticSearchSpecificOperations instance that provides Elasticsearch functionality
 * @returns A map of tool names to their corresponding handler functions
 *
 * @example
 * ```typescript
 * const operations = new ElasticSearchSpecificOperations(elasticClient);
 * const handlers = createElasticSearchToolHandlers(operations);
 *
 * // Execute a handler with default connection
 * const result = await handlers.elasticsearch_search({
 *   index_name: 'products',
 *   query: { match: { name: 'laptop' } },
 *   size: 10
 * });
 *
 * // Execute with specific connection alias
 * const prodResult = await handlers.elasticsearch_search({
 *   index_name: 'products',
 *   query: { match: { name: 'laptop' } },
 *   alias: 'production'
 * });
 * ```
 */
export function createElasticSearchToolHandlers(
  operations: ElasticSearchSpecificOperations,
): ToolHandlerMap {
  return {
    // Connection Management
    elasticsearch_list_connections: () => operations.listConnections(),

    // Cluster Operations
    elasticsearch_get_cluster_health: (args: ToolArguments) => operations.getClusterHealth(getAlias(args)),
    elasticsearch_get_cluster_info: (args: ToolArguments) => operations.getClusterInfo(getAlias(args)),

    // Index Operations (Read-only)
    elasticsearch_list_indices: (args: ToolArguments) => operations.listIndices(getAlias(args)),

    elasticsearch_get_index: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      return operations.getIndex(args.index_name, getAlias(args));
    },

    elasticsearch_get_mapping: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      return operations.getMapping(args.index_name, getAlias(args));
    },

    elasticsearch_get_index_settings: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      return operations.getIndexSettings(args.index_name, getAlias(args));
    },

    // Document Operations (Read-only)
    elasticsearch_get_document: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      if (!hasStringProperty(args, 'id')) {
        throw new Error('Argument \'id\' must be a string.');
      }
      return operations.getDocument(args.index_name, args.id, getAlias(args));
    },

    // Search Operations
    elasticsearch_search: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      if (!hasProperty(args, 'query')) {
        throw new Error('Argument \'query\' is required.');
      }
      const options: Record<string, unknown> = {};
      if (hasProperty(args, 'from') && typeof args.from === 'number') {
        options.from = args.from;
      }
      if (hasProperty(args, 'size') && typeof args.size === 'number') {
        options.size = args.size;
      }
      if (hasProperty(args, 'sort')) {
        options.sort = args.sort;
      }
      if (hasProperty(args, '_source')) {
        options._source = args._source;
      }
      return operations.search(
        args.index_name,
        args.query as Record<string, unknown>,
        Object.keys(options).length > 0 ? options : undefined,
        getAlias(args),
      );
    },

    elasticsearch_count: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      const query = hasProperty(args, 'query') ? (args.query as Record<string, unknown>) : undefined;
      return operations.count(args.index_name, query, getAlias(args));
    },

    elasticsearch_aggregate: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      if (!hasProperty(args, 'aggregations')) {
        throw new Error('Argument \'aggregations\' is required.');
      }
      const query = hasProperty(args, 'query') ? (args.query as Record<string, unknown>) : undefined;
      return operations.aggregate(
        args.index_name,
        args.aggregations as Record<string, unknown>,
        query,
        getAlias(args),
      );
    },

    // Alias Operations
    elasticsearch_list_aliases: (args: ToolArguments) => operations.listAliases(getAlias(args)),

    // Write Operations

    // Index Management (Write)
    elasticsearch_create_index: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      const settings = hasProperty(args, 'settings') ? (args.settings as Record<string, unknown>) : undefined;
      const mappings = hasProperty(args, 'mappings')
        ? (args.mappings as { properties: Record<string, { type: string; [key: string]: unknown }> })
        : undefined;
      return operations.createIndex(args.index_name, settings, mappings, getAlias(args));
    },

    elasticsearch_delete_index: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      return operations.deleteIndex(args.index_name, getAlias(args));
    },

    elasticsearch_refresh_index: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      return operations.refreshIndex(args.index_name, getAlias(args));
    },

    // Document Operations (Write)
    elasticsearch_index_document: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      if (!hasProperty(args, 'document')) {
        throw new Error('Argument \'document\' is required.');
      }
      const id = hasStringProperty(args, 'id') ? args.id : undefined;
      return operations.indexDocument(
        args.index_name,
        args.document as Record<string, unknown>,
        id,
        getAlias(args),
      );
    },

    elasticsearch_update_document: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      if (!hasStringProperty(args, 'id')) {
        throw new Error('Argument \'id\' must be a string.');
      }
      if (!hasProperty(args, 'doc')) {
        throw new Error('Argument \'doc\' is required.');
      }
      return operations.updateDocument(
        args.index_name,
        args.id,
        args.doc as Record<string, unknown>,
        getAlias(args),
      );
    },

    elasticsearch_delete_document: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      if (!hasStringProperty(args, 'id')) {
        throw new Error('Argument \'id\' must be a string.');
      }
      return operations.deleteDocument(args.index_name, args.id, getAlias(args));
    },

    elasticsearch_bulk: (args: ToolArguments) => {
      if (!hasProperty(args, 'operations') || !Array.isArray(args.operations)) {
        throw new Error('Argument \'operations\' must be an array.');
      }
      return operations.bulkOperations(args.operations, getAlias(args));
    },

    // Alias Operations (Write)
    elasticsearch_create_alias: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      if (!hasStringProperty(args, 'alias_name')) {
        throw new Error('Argument \'alias_name\' must be a string.');
      }
      return operations.createAlias(args.index_name, args.alias_name, getAlias(args));
    },

    elasticsearch_delete_alias: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'index_name')) {
        throw new Error('Argument \'index_name\' must be a string.');
      }
      if (!hasStringProperty(args, 'alias_name')) {
        throw new Error('Argument \'alias_name\' must be a string.');
      }
      return operations.deleteAlias(args.index_name, args.alias_name, getAlias(args));
    },
  };
}
