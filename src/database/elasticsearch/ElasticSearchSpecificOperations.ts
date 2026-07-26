/**
 * SearchOptions interface for configuring Elasticsearch search queries.
 *
 * @interface SearchOptions
 */
export interface SearchOptions {
  /**
   * The starting offset for pagination (default: 0).
   */
  from?: number;

  /**
   * The maximum number of results to return.
   */
  size?: number;

  /**
   * Array of sort specifications with field names and order directions.
   *
   * @example
   * ```typescript
   * [{ timestamp: 'desc' }, { score: 'asc' }]
   * ```
   */
  sort?: Record<string, 'asc' | 'desc'>[];

  /**
   * Fields to include in the response. Set to false to exclude source, or provide array of field names.
   */
  _source?: string[] | boolean;

  /**
   * Highlight configuration for matching terms in search results.
   */
  highlight?: {
    fields: Record<string, object>;
  };
}

/**
 * IndexSettings interface for configuring Elasticsearch index settings.
 *
 * @interface IndexSettings
 */
export interface IndexSettings {
  /**
   * Number of primary shards for the index.
   */
  number_of_shards?: number;

  /**
   * Number of replica shards for the index.
   */
  number_of_replicas?: number;

  /**
   * Additional index settings (e.g., refresh_interval, max_result_window).
   */
  [key: string]: unknown;
}

/**
 * MappingProperties interface for defining field mappings in an index.
 *
 * @interface MappingProperties
 */
export interface MappingProperties {
  /**
   * Field mapping definition with type and additional properties.
   *
   * @example
   * ```typescript
   * {
   *   title: { type: 'text', analyzer: 'standard' },
   *   timestamp: { type: 'date', format: 'epoch_millis' }
   * }
   * ```
   */
  [field: string]: {
    type: string;
    [key: string]: unknown;
  };
}

/**
 * ElasticsearchConnectionInfo interface for connection status information.
 *
 * @interface ElasticsearchConnectionInfo
 */
/**
 * Connection information for an Elasticsearch instance.
 *
 * This interface provides metadata about a configured Elasticsearch connection,
 * including its current status and server information when connected.
 *
 * @interface ElasticsearchConnectionInfo
 *
 * @example
 * ```typescript
 * const connections = await es.listConnections();
 * connections.forEach(conn => {
 *   console.log(`${conn.alias}: ${conn.isConnected ? 'connected' : conn.status}`);
 *   if (conn.server) {
 *     console.log(`  Cluster: ${conn.server.clusterName}, Version: ${conn.server.version}`);
 *   }
 * });
 * ```
 */
export interface ElasticsearchConnectionInfo {
  /** Unique identifier for this connection */
  alias: string;
  /** Elasticsearch server URL */
  url: string;
  /** Whether this is the default connection */
  isDefault: boolean;
  /** Whether the connection is currently active */
  isConnected: boolean;
  /** Connection status description (connected, disconnected, or error message) */
  status: string;
  /** Server metadata when connected, null if disconnected or error */
  server: {
    /** Elasticsearch cluster name */
    clusterName?: string;
    /** Elasticsearch server version */
    version?: string;
  } | null;
}

/**
 * ElasticSearchSpecificOperations interface defining all operations
 * available for ElasticSearch/OpenSearch database management.
 *
 * This interface provides methods for cluster management, index operations,
 * document CRUD, search queries, and alias management.
 *
 * All methods accept an optional `alias` parameter as the last argument
 * to specify which Elasticsearch connection to use. If not provided,
 * the default connection will be used.
 *
 * @interface ElasticSearchSpecificOperations
 */
export interface ElasticSearchSpecificOperations {
  // Connection Management

  /**
   * Lists all configured Elasticsearch connections with their status.
   *
   * @returns A promise resolving to an array of connection information
   *
   * @example
   * ```typescript
   * const connections = await operations.listConnections();
   * connections.forEach(c => console.log(`${c.alias}: ${c.isConnected ? 'connected' : 'disconnected'}`));
   * ```
   */
  listConnections(): Promise<ElasticsearchConnectionInfo[]>;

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
  getAliases(): string[];

  // Cluster Operations

  /**
   * Retrieves the current health status of the ElasticSearch cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to cluster health information including status, number of nodes, and active shards
   *
   * @example
   * ```typescript
   * const health = await operations.getClusterHealth();
   * console.log(health.status); // 'green', 'yellow', or 'red'
   *
   * // Use specific connection
   * const prodHealth = await operations.getClusterHealth('production');
   * ```
   */
  getClusterHealth(alias?: string): Promise<unknown>;

  /**
   * Retrieves general information about the ElasticSearch cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to cluster information including version, cluster name, and node details
   *
   * @example
   * ```typescript
   * const info = await operations.getClusterInfo();
   * console.log(info.version.number);
   * ```
   */
  getClusterInfo(alias?: string): Promise<unknown>;

  // Index Operations

  /**
   * Lists all indices in the ElasticSearch cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of index information objects
   *
   * @example
   * ```typescript
   * const indices = await operations.listIndices();
   * indices.forEach(index => console.log(index.index));
   * ```
   */
  listIndices(alias?: string): Promise<unknown>;

  /**
   * Retrieves detailed information about a specific index.
   *
   * @param indexName - The name of the index to retrieve
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to index configuration including settings and mappings
   *
   * @example
   * ```typescript
   * const indexInfo = await operations.getIndex('my-index');
   * ```
   */
  getIndex(indexName: string, alias?: string): Promise<unknown>;

  /**
   * Creates a new index with optional settings and mappings.
   *
   * @param indexName - The name of the index to create
   * @param settings - Optional index settings (shards, replicas, etc.)
   * @param mappings - Optional field mappings for the index
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the creation response
   *
   * @example
   * ```typescript
   * await operations.createIndex('my-index', {
   *   number_of_shards: 3,
   *   number_of_replicas: 1
   * }, {
   *   properties: {
   *     title: { type: 'text' },
   *     timestamp: { type: 'date' }
   *   }
   * });
   * ```
   */
  createIndex(
    indexName: string,
    settings?: IndexSettings,
    mappings?: { properties: MappingProperties },
    alias?: string,
  ): Promise<unknown>;

  /**
   * Deletes an existing index from the cluster.
   *
   * @param indexName - The name of the index to delete
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the deletion response
   *
   * @example
   * ```typescript
   * await operations.deleteIndex('old-index');
   * ```
   */
  deleteIndex(indexName: string, alias?: string): Promise<unknown>;

  /**
   * Retrieves the field mappings for a specific index.
   *
   * @param indexName - The name of the index
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the mapping configuration
   *
   * @example
   * ```typescript
   * const mappings = await operations.getMapping('my-index');
   * ```
   */
  getMapping(indexName: string, alias?: string): Promise<unknown>;

  /**
   * Updates or adds field mappings to an existing index.
   *
   * @param indexName - The name of the index
   * @param properties - The mapping properties to add or update
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the update response
   *
   * @example
   * ```typescript
   * await operations.putMapping('my-index', {
   *   new_field: { type: 'keyword' }
   * });
   * ```
   */
  putMapping(indexName: string, properties: MappingProperties, alias?: string): Promise<unknown>;

  /**
   * Retrieves the current settings for a specific index.
   *
   * @param indexName - The name of the index
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the index settings
   *
   * @example
   * ```typescript
   * const settings = await operations.getIndexSettings('my-index');
   * ```
   */
  getIndexSettings(indexName: string, alias?: string): Promise<unknown>;

  /**
   * Updates the settings for an existing index.
   *
   * @param indexName - The name of the index
   * @param settings - The settings to update
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the update response
   *
   * @example
   * ```typescript
   * await operations.updateIndexSettings('my-index', {
   *   index: { number_of_replicas: 2 }
   * });
   * ```
   */
  updateIndexSettings(indexName: string, settings: Record<string, unknown>, alias?: string): Promise<unknown>;

  // Document Operations

  /**
   * Retrieves a document by its ID from a specific index.
   *
   * @param indexName - The name of the index
   * @param id - The document ID
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the document data
   *
   * @example
   * ```typescript
   * const doc = await operations.getDocument('my-index', 'doc-123');
   * console.log(doc._source);
   * ```
   */
  getDocument(indexName: string, id: string, alias?: string): Promise<unknown>;

  /**
   * Indexes a new document or updates an existing one.
   *
   * @param indexName - The name of the index
   * @param document - The document data to index
   * @param id - Optional document ID (auto-generated if not provided)
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the indexing response including document ID
   *
   * @example
   * ```typescript
   * const result = await operations.indexDocument('my-index', {
   *   title: 'Hello World',
   *   content: 'This is a test document'
   * }, 'doc-123');
   * ```
   */
  indexDocument(indexName: string, document: Record<string, unknown>, id?: string, alias?: string): Promise<unknown>;

  /**
   * Updates specific fields of an existing document.
   *
   * @param indexName - The name of the index
   * @param id - The document ID
   * @param doc - The fields to update
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the update response
   *
   * @example
   * ```typescript
   * await operations.updateDocument('my-index', 'doc-123', {
   *   status: 'updated'
   * });
   * ```
   */
  updateDocument(indexName: string, id: string, doc: Record<string, unknown>, alias?: string): Promise<unknown>;

  /**
   * Deletes a document by its ID from a specific index.
   *
   * @param indexName - The name of the index
   * @param id - The document ID
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the deletion response
   *
   * @example
   * ```typescript
   * await operations.deleteDocument('my-index', 'doc-123');
   * ```
   */
  deleteDocument(indexName: string, id: string, alias?: string): Promise<unknown>;

  /**
   * Performs bulk operations (index, update, delete) in a single request.
   *
   * @param operations - Array of bulk operation objects
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the bulk operation results
   *
   * @example
   * ```typescript
   * await operations.bulkOperations([
   *   { index: { _index: 'my-index', _id: '1' } },
   *   { title: 'Document 1' },
   *   { delete: { _index: 'my-index', _id: '2' } }
   * ]);
   * ```
   */
  bulkOperations(operations: unknown[], alias?: string): Promise<unknown>;

  // Search Operations

  /**
   * Performs a search query on a specific index.
   *
   * @param indexName - The name of the index to search
   * @param query - The search query in Elasticsearch DSL format
   * @param options - Optional search configuration (pagination, sorting, etc.)
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to search results with hits and metadata
   *
   * @example
   * ```typescript
   * const results = await operations.search('my-index', {
   *   match: { title: 'hello' }
   * }, {
   *   from: 0,
   *   size: 10,
   *   sort: [{ timestamp: 'desc' }]
   * });
   * ```
   */
  search(indexName: string, query: Record<string, unknown>, options?: SearchOptions, alias?: string): Promise<unknown>;

  /**
   * Counts the number of documents matching a query.
   *
   * @param indexName - The name of the index
   * @param query - Optional query to filter documents (counts all if not provided)
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the count result
   *
   * @example
   * ```typescript
   * const count = await operations.count('my-index', {
   *   match: { status: 'active' }
   * });
   * console.log(count.count);
   * ```
   */
  count(indexName: string, query?: Record<string, unknown>, alias?: string): Promise<unknown>;

  /**
   * Performs aggregations on documents in an index.
   *
   * @param indexName - The name of the index
   * @param aggregations - The aggregation definitions
   * @param query - Optional query to filter documents before aggregating
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to aggregation results
   *
   * @example
   * ```typescript
   * const aggs = await operations.aggregate('my-index', {
   *   status_count: {
   *     terms: { field: 'status.keyword' }
   *   }
   * });
   * ```
   */
  aggregate(
    indexName: string,
    aggregations: Record<string, unknown>,
    query?: Record<string, unknown>,
    alias?: string,
  ): Promise<unknown>;

  // Alias Operations

  /**
   * Lists all index aliases in the cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of alias information
   *
   * @example
   * ```typescript
   * const aliases = await operations.listAliases();
   * ```
   */
  listAliases(alias?: string): Promise<unknown>;

  /**
   * Creates an alias for an existing index.
   *
   * @param indexName - The name of the index
   * @param aliasName - The alias name to create
   * @param connectionAlias - Optional connection alias to use
   * @returns A promise resolving to the creation response
   *
   * @example
   * ```typescript
   * await operations.createAlias('my-index-v1', 'my-index');
   * ```
   */
  createAlias(indexName: string, aliasName: string, connectionAlias?: string): Promise<unknown>;

  /**
   * Deletes an alias from an index.
   *
   * @param indexName - The name of the index
   * @param aliasName - The alias name to delete
   * @param connectionAlias - Optional connection alias to use
   * @returns A promise resolving to the deletion response
   *
   * @example
   * ```typescript
   * await operations.deleteAlias('my-index-v1', 'my-index');
   * ```
   */
  deleteAlias(indexName: string, aliasName: string, connectionAlias?: string): Promise<unknown>;

  // Index Management

  /**
   * Refreshes an index to make recent changes available for search.
   *
   * @param indexName - The name of the index to refresh
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the refresh response
   *
   * @example
   * ```typescript
   * await operations.refreshIndex('my-index');
   * ```
   */
  refreshIndex(indexName: string, alias?: string): Promise<unknown>;

  /**
   * Flushes an index to ensure all data is written to disk.
   *
   * @param indexName - The name of the index to flush
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the flush response
   *
   * @example
   * ```typescript
   * await operations.flushIndex('my-index');
   * ```
   */
  flushIndex(indexName: string, alias?: string): Promise<unknown>;
}
