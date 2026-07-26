import { Client } from '@opensearch-project/opensearch';
import { Database } from '../Database';
import {
  ElasticSearchSpecificOperations,
  ElasticsearchConnectionInfo,
  SearchOptions,
  IndexSettings,
  MappingProperties,
} from './ElasticSearchSpecificOperations';
import { ToolHandlerMap } from '../../handlers/types';
import { createElasticSearchToolHandlers } from '../../handlers/elasticsearch/handlers';
import { registerDatabase } from '../DatabaseRegistry';
import { DatabaseType } from '../types';
import { getElasticsearchConnections, ElasticsearchConnectionConfig } from '../../config';
import { logger } from '../../utils/logger';

/**
 * ElasticSearchOperations class provides comprehensive ElasticSearch/OpenSearch
 * database management capabilities including cluster operations, index management,
 * document CRUD, search queries, and alias management.
 *
 * This class supports multiple connections identified by aliases, automatic
 * reconnection, and idle timeout management.
 *
 * @class ElasticSearchOperations
 * @implements {Database}
 * @implements {ElasticSearchSpecificOperations}
 *
 * @example
 * ```typescript
 * const operations = new ElasticSearchOperations();
 * await operations.connect();
 * const indices = await operations.listIndices('production');
 * ```
 */
export class ElasticSearchOperations implements Database, ElasticSearchSpecificOperations {
  private readonly clients: Map<string, Client> = new Map();
  private readonly configs: ElasticsearchConnectionConfig[] = [];
  private readonly defaultAlias: string | null = null;
  private readonly idleTimers: Map<string, NodeJS.Timeout> = new Map();
  /**
   * Tracks pending connection creation promises to prevent race conditions.
   * When multiple concurrent requests try to create the same connection,
   * all but the first will wait for the pending promise instead of creating duplicates.
   */
  private readonly pendingConnections: Map<string, Promise<Client>> = new Map();

  /**
   * Creates a new ElasticSearchOperations instance and loads connection configurations.
   * Identifies the default connection from the configuration.
   */
  constructor() {
    this.configs = getElasticsearchConnections();
    const defaultConfig = this.configs.find((c) => c.isDefault);
    this.defaultAlias = defaultConfig?.alias || this.configs[0]?.alias || null;
  }

  /**
   * Establishes connections to all configured Elasticsearch instances.
   *
   * @throws {Error} If connection to any Elasticsearch instance fails
   *
   * @example
   * ```typescript
   * const es = new ElasticSearchOperations();
   * await es.connect();
   * ```
   */
  async connect(): Promise<void> {
    if (this.configs.length === 0) {
      logger.error('ElasticSearch: No connections configured');
      return;
    }

    for (const config of this.configs) {
      try {
        const clientOptions: Record<string, unknown> = { node: config.url };

        if (config.username && config.password) {
          clientOptions.auth = { username: config.username, password: config.password };
        }

        // SSL configuration - default to not rejecting unauthorized for development
        clientOptions.ssl = { rejectUnauthorized: false };

        const client = new Client(clientOptions);

        // Test connection
        await client.cluster.health({});

        this.clients.set(config.alias, client);
        logger.error(`ElasticSearch [${config.alias}] connection established (${config.url})`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error(`ElasticSearch [${config.alias}] failed to connect:`, message);
        // Continue with other connections - partial connections allowed
      }
    }
  }

  /**
   * Closes all Elasticsearch connections and clears idle timers.
   *
   * @example
   * ```typescript
   * await es.disconnect();
   * ```
   */
  async disconnect(): Promise<void> {
    // Clear all idle timers
    for (const timer of this.idleTimers.values()) {
      clearTimeout(timer);
    }
    this.idleTimers.clear();

    // Close all clients
    for (const [alias, client] of this.clients.entries()) {
      await client.close();
      logger.error(`ElasticSearch [${alias}] connection closed`);
    }
    this.clients.clear();
  }

  /**
   * Gets the Elasticsearch-specific operations interface.
   *
   * @returns This instance as ElasticSearchSpecificOperations
   */
  getOperations(): ElasticSearchSpecificOperations {
    return this;
  }

  /**
   * Creates tool handlers for MCP integration.
   *
   * @returns Map of tool handlers for Elasticsearch operations
   */
  createToolHandlers(): ToolHandlerMap {
    return createElasticSearchToolHandlers(this);
  }

  /**
   * Get all configured connection aliases.
   *
   * @returns An array of connection alias strings
   *
   * @example
   * ```typescript
   * const aliases = es.getAliases(); // ['production', 'staging']
   * ```
   */
  getAliases(): string[] {
    return Array.from(this.clients.keys());
  }

  /**
   * Get the default connection alias.
   *
   * @returns The default alias string, or null if no default is configured
   *
   * @example
   * ```typescript
   * const defaultAlias = es.getDefaultAlias(); // 'production'
   * ```
   */
  getDefaultAlias(): string | null {
    return this.defaultAlias;
  }

  /**
   * Gets an Elasticsearch client for the specified alias or the default connection.
   * If the client connection is lost, attempts to reconnect automatically.
   * Resets the idle timer for the connection.
   *
   * Uses pendingConnections pattern to prevent race conditions when multiple
   * concurrent requests try to create the same connection.
   *
   * @param alias - Optional connection alias
   * @returns Promise resolving to the Elasticsearch client instance
   * @throws {Error} If no connection is configured, alias is unknown, or reconnection fails
   */
  private async getClient(alias?: string): Promise<Client> {
    const targetAlias = alias || this.defaultAlias;

    if (!targetAlias) {
      throw new Error('No ElasticSearch connection configured');
    }

    // Check if there's already a pending connection being created
    const pendingConnection = this.pendingConnections.get(targetAlias);
    if (pendingConnection) {
      // Wait for the existing connection creation to complete
      return pendingConnection;
    }

    let client = this.clients.get(targetAlias);
    if (!client) {
      // Try to create a new connection for this alias
      const config = this.configs.find((c) => c.alias === targetAlias);
      if (!config) {
        const available = this.configs.map((c) => c.alias).join(', ');
        throw new Error(`Unknown ElasticSearch alias: '${targetAlias}'. Available: ${available}`);
      }

      // Create connection promise and register it to prevent race conditions
      logger.error(`ElasticSearch [${targetAlias}]: creating new connection...`);
      const connectionPromise = this.createClientWithCleanup(targetAlias, config);
      this.pendingConnections.set(targetAlias, connectionPromise);

      try {
        client = await connectionPromise;
      } finally {
        // Always clean up pending connection entry
        this.pendingConnections.delete(targetAlias);
      }
    }

    // Validate connection by health check
    try {
      await client.cluster.health({});
    } catch {
      // Connection lost, attempt to reconnect
      logger.error(`ElasticSearch [${targetAlias}] connection lost, reconnecting...`);
      const config = this.configs.find((c) => c.alias === targetAlias);
      if (!config) {
        throw new Error(`ElasticSearch [${targetAlias}] configuration not found`);
      }

      try {
        await client.close();
      } catch {
        // Ignore cleanup errors
      }
      this.clients.delete(targetAlias);

      // Use pending connection pattern for reconnection as well
      const reconnectPromise = this.createClientWithCleanup(targetAlias, config);
      this.pendingConnections.set(targetAlias, reconnectPromise);

      try {
        client = await reconnectPromise;
        logger.error(`ElasticSearch [${targetAlias}] reconnected successfully`);
      } finally {
        this.pendingConnections.delete(targetAlias);
      }
    }

    this.resetIdleTimer(targetAlias);
    return client;
  }

  /**
   * Creates a new Elasticsearch client and stores it in the clients map.
   * This method encapsulates the connection creation logic for use with pendingConnections.
   *
   * @param alias - The connection alias
   * @param config - Elasticsearch connection configuration
   * @returns Promise resolving to the connected Elasticsearch client
   * @private
   */
  private async createClientWithCleanup(alias: string, config: ElasticsearchConnectionConfig): Promise<Client> {
    const clientOptions: Record<string, unknown> = { node: config.url };

    if (config.username && config.password) {
      clientOptions.auth = { username: config.username, password: config.password };
    }
    clientOptions.ssl = { rejectUnauthorized: false };

    const client = new Client(clientOptions);
    await client.cluster.health({});
    this.clients.set(alias, client);
    logger.error(`ElasticSearch [${alias}] connection established (${config.url})`);
    return client;
  }

  /**
   * Resets the idle timeout timer for a connection.
   * When the timeout expires, the connection is released.
   *
   * Important: The client is removed from the map BEFORE attempting to close it
   * to prevent race conditions where another request uses a closing client.
   *
   * @param alias - The connection alias
   */
  private resetIdleTimer(alias: string): void {
    const existingTimer = this.idleTimers.get(alias);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const config = this.configs.find((c) => c.alias === alias);
    const idleTimeout = config?.idleTimeout || 300000;

    const timer = setTimeout(() => {
      const client = this.clients.get(alias);
      if (client) {
        logger.error(`ElasticSearch [${alias}] connection idle timeout, closing...`);
        // CRITICAL: Remove from map FIRST to prevent other requests from using closing client
        this.clients.delete(alias);
        // Then close asynchronously - errors are ignored as this is cleanup
        client.close().catch(() => {
          // Ignore cleanup errors
        });
      }
    }, idleTimeout);

    this.idleTimers.set(alias, timer);
  }

  // ==================== Connection Management ====================

  /**
   * List all configured Elasticsearch connections with their status and metadata.
   *
   * Retrieves information about each configured connection including its current
   * status, cluster name, and version. Uses 5-second timeout for health checks.
   *
   * @returns An array of connection information objects
   *
   * @example
   * ```typescript
   * const connections = await es.listConnections();
   * connections.forEach(conn => {
   *   console.log(`${conn.alias}: ${conn.status}`);
   * });
   * ```
   */
  async listConnections(): Promise<ElasticsearchConnectionInfo[]> {
    const HEALTH_CHECK_TIMEOUT = 5000;
    const connections: ElasticsearchConnectionInfo[] = [];

    for (const config of this.configs) {
      const client = this.clients.get(config.alias);
      let status = 'disconnected';
      let serverInfo: { clusterName?: string; version?: string } | null = null;

      if (client) {
        try {
          // Health check with 5-second timeout
          const infoPromise = client.info();
          const timeoutPromise = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Health check timeout')), HEALTH_CHECK_TIMEOUT)
          );

          const info = await Promise.race([infoPromise, timeoutPromise]);
          status = 'connected';
          serverInfo = {
            clusterName: (info.body as Record<string, unknown>).cluster_name as string,
            version: ((info.body as Record<string, unknown>).version as Record<string, unknown>)?.number as string,
          };
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (message === 'Health check timeout') {
            status = 'timeout';
          } else {
            status = `error: ${message}`;
          }
        }
      }

      connections.push({
        alias: config.alias,
        url: config.url,
        isDefault: config.alias === this.defaultAlias,
        isConnected: status === 'connected',
        status,
        server: serverInfo,
      });
    }

    return connections;
  }

  // ==================== Cluster Operations ====================

  /**
   * Retrieves the current health status of the ElasticSearch cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to cluster health information including status, number of nodes, and active shards
   *
   * @example
   * ```typescript
   * const health = await operations.getClusterHealth('production');
   * console.log(health.status); // 'green', 'yellow', or 'red'
   * ```
   */
  async getClusterHealth(alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.cluster.health({});
    return response.body;
  }

  /**
   * Retrieves general information about the ElasticSearch cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to cluster information including version, cluster name, and node details
   *
   * @example
   * ```typescript
   * const info = await operations.getClusterInfo('production');
   * console.log(info.version.number);
   * ```
   */
  async getClusterInfo(alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.info();
    return response.body;
  }

  // ==================== Index Operations ====================

  /**
   * Lists all indices in the ElasticSearch cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of index information objects
   *
   * @example
   * ```typescript
   * const indices = await operations.listIndices('production');
   * indices.forEach(index => console.log(index.index));
   * ```
   */
  async listIndices(alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.cat.indices({ format: 'json' });
    return response.body;
  }

  /**
   * Retrieves detailed information about a specific index.
   *
   * @param indexName - The name of the index to retrieve
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to index configuration including settings and mappings
   *
   * @example
   * ```typescript
   * const indexInfo = await operations.getIndex('my-index', 'production');
   * ```
   */
  async getIndex(indexName: string, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.indices.get({ index: indexName });
    return response.body;
  }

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
   * }, 'production');
   * ```
   */
  async createIndex(
    indexName: string,
    settings?: IndexSettings,
    mappings?: { properties: MappingProperties },
    alias?: string,
  ): Promise<unknown> {
    const client = await this.getClient(alias);
    const body: Record<string, unknown> = {};
    if (settings) body.settings = settings;
    if (mappings) body.mappings = mappings;

    const response = await client.indices.create({
      index: indexName,
      body,
    });
    return response.body;
  }

  /**
   * Deletes an existing index from the cluster.
   *
   * @param indexName - The name of the index to delete
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the deletion response
   *
   * @example
   * ```typescript
   * await operations.deleteIndex('old-index', 'production');
   * ```
   */
  async deleteIndex(indexName: string, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.indices.delete({ index: indexName });
    return response.body;
  }

  /**
   * Retrieves the field mappings for a specific index.
   *
   * @param indexName - The name of the index
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the mapping configuration
   *
   * @example
   * ```typescript
   * const mappings = await operations.getMapping('my-index', 'production');
   * ```
   */
  async getMapping(indexName: string, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.indices.getMapping({ index: indexName });
    return response.body;
  }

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
   * }, 'production');
   * ```
   */
  async putMapping(indexName: string, properties: MappingProperties, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.indices.putMapping({
      index: indexName,
      body: { properties } as Record<string, unknown>,
    });
    return response.body;
  }

  /**
   * Retrieves the current settings for a specific index.
   *
   * @param indexName - The name of the index
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the index settings
   *
   * @example
   * ```typescript
   * const settings = await operations.getIndexSettings('my-index', 'production');
   * ```
   */
  async getIndexSettings(indexName: string, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.indices.getSettings({ index: indexName });
    return response.body;
  }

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
   * }, 'production');
   * ```
   */
  async updateIndexSettings(indexName: string, settings: Record<string, unknown>, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.indices.putSettings({
      index: indexName,
      body: settings,
    });
    return response.body;
  }

  // ==================== Document Operations ====================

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
   * const doc = await operations.getDocument('my-index', 'doc-123', 'production');
   * console.log(doc._source);
   * ```
   */
  async getDocument(indexName: string, id: string, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.get({ index: indexName, id });
    return response.body;
  }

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
   * }, 'doc-123', 'production');
   * ```
   */
  async indexDocument(
    indexName: string,
    document: Record<string, unknown>,
    id?: string,
    alias?: string,
  ): Promise<unknown> {
    const client = await this.getClient(alias);
    const params = {
      index: indexName,
      body: document,
      ...(id && { id }),
    };

    const response = await client.index(params);
    return response.body;
  }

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
   * }, 'production');
   * ```
   */
  async updateDocument(
    indexName: string,
    id: string,
    doc: Record<string, unknown>,
    alias?: string,
  ): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.update({
      index: indexName,
      id,
      body: { doc },
    });
    return response.body;
  }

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
   * await operations.deleteDocument('my-index', 'doc-123', 'production');
   * ```
   */
  async deleteDocument(indexName: string, id: string, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.delete({ index: indexName, id });
    return response.body;
  }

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
   * ], 'production');
   * ```
   */
  async bulkOperations(operations: unknown[], alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.bulk({ body: operations as Record<string, unknown>[] });
    return response.body;
  }

  // ==================== Search Operations ====================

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
   * }, 'production');
   * ```
   */
  async search(
    indexName: string,
    query: Record<string, unknown>,
    options?: SearchOptions,
    alias?: string,
  ): Promise<unknown> {
    const client = await this.getClient(alias);
    const body: Record<string, unknown> = { query };

    if (options?.from !== undefined) body.from = options.from;
    if (options?.size !== undefined) body.size = options.size;
    if (options?.sort) body.sort = options.sort;
    if (options?._source !== undefined) body._source = options._source;
    if (options?.highlight) body.highlight = options.highlight;

    const response = await client.search({
      index: indexName,
      body,
    });
    return response.body;
  }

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
   * }, 'production');
   * console.log(count.count);
   * ```
   */
  async count(indexName: string, query?: Record<string, unknown>, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const params: Record<string, unknown> = { index: indexName };
    if (query) {
      params.body = { query };
    }
    const response = await client.count(params);
    return response.body;
  }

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
   * }, undefined, 'production');
   * ```
   */
  async aggregate(
    indexName: string,
    aggregations: Record<string, unknown>,
    query?: Record<string, unknown>,
    alias?: string,
  ): Promise<unknown> {
    const client = await this.getClient(alias);
    const body: Record<string, unknown> = {
      size: 0,
      aggs: aggregations,
    };
    if (query) body.query = query;

    const response = await client.search({
      index: indexName,
      body,
    });
    return response.body;
  }

  // ==================== Alias Operations ====================

  /**
   * Lists all index aliases in the cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to an array of alias information
   *
   * @example
   * ```typescript
   * const aliases = await operations.listAliases('production');
   * ```
   */
  async listAliases(alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.cat.aliases({ format: 'json' });
    return response.body;
  }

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
   * await operations.createAlias('my-index-v1', 'my-index', 'production');
   * ```
   */
  async createAlias(indexName: string, aliasName: string, connectionAlias?: string): Promise<unknown> {
    const client = await this.getClient(connectionAlias);
    const response = await client.indices.putAlias({
      index: indexName,
      name: aliasName,
    });
    return response.body;
  }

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
   * await operations.deleteAlias('my-index-v1', 'my-index', 'production');
   * ```
   */
  async deleteAlias(indexName: string, aliasName: string, connectionAlias?: string): Promise<unknown> {
    const client = await this.getClient(connectionAlias);
    const response = await client.indices.deleteAlias({
      index: indexName,
      name: aliasName,
    });
    return response.body;
  }

  // ==================== Index Management ====================

  /**
   * Refreshes an index to make recent changes available for search.
   *
   * @param indexName - The name of the index to refresh
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the refresh response
   *
   * @example
   * ```typescript
   * await operations.refreshIndex('my-index', 'production');
   * ```
   */
  async refreshIndex(indexName: string, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.indices.refresh({ index: indexName });
    return response.body;
  }

  /**
   * Flushes an index to ensure all data is written to disk.
   *
   * @param indexName - The name of the index to flush
   * @param alias - Optional connection alias to use
   * @returns A promise resolving to the flush response
   *
   * @example
   * ```typescript
   * await operations.flushIndex('my-index', 'production');
   * ```
   */
  async flushIndex(indexName: string, alias?: string): Promise<unknown> {
    const client = await this.getClient(alias);
    const response = await client.indices.flush({ index: indexName });
    return response.body;
  }
}

// Register ElasticSearch database type
registerDatabase(DatabaseType.Elasticsearch, ElasticSearchOperations);
