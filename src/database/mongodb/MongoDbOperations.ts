import {
  MongoClient,
  Db,
  Collection,
  Document,
  Filter,
  UpdateFilter,
  FindOptions,
  AggregateOptions,
  IndexSpecification,
} from 'mongodb';
import { logger } from '../../utils/logger';
import { BaseConnectionManager } from '../BaseConnectionManager';
import { MongoDbSpecificOperations } from './MongoDbSpecificOperations';
import { ToolHandlerMap } from '../../handlers/types';
import { createMongoDbToolHandlers } from '../../handlers/mongodb/handlers';
import { registerDatabase } from '../DatabaseRegistry';
import { DatabaseType } from '../types';

/**
 * Collection statistics result interface.
 */
interface CollectionStats {
  ns: string;
  count: number;
  size: number;
  avgObjSize: number;
  storageSize: number;
  totalIndexSize: number;
  indexSizes: Record<string, number>;
  nindexes: number;
}

/**
 * Implements MongoDB database operations with connection management.
 *
 * This class extends BaseConnectionManager to provide automatic connection
 * lifecycle management including idle timeout handling and reconnection.
 * It implements all MongoDB-specific operations for database and collection
 * management, CRUD operations, aggregation, and indexing.
 *
 * @example
 * ```typescript
 * const mongo = new MongoDbOperations();
 * await mongo.connect();
 * const users = await mongo.findMany('mydb', 'users', { active: true });
 * await mongo.disconnect();
 * ```
 */
export class MongoDbOperations
  extends BaseConnectionManager<MongoClient, MongoDbSpecificOperations>
  implements MongoDbSpecificOperations
{
  private dbInstance: Db | null = null;
  private uri: string | undefined;
  private readonly IDLE_TIMEOUT = parseInt(process.env.MONGODB_IDLE_TIMEOUT || '300000');

  /**
   * Get the configured idle timeout in milliseconds.
   *
   * @returns The idle timeout value from environment or default (300000ms)
   */
  protected getIdleTimeout(): number {
    return this.IDLE_TIMEOUT;
  }

  /**
   * Get the connection name for logging purposes.
   *
   * @returns The string 'MongoDB'
   */
  protected getConnectionName(): string {
    return 'MongoDB';
  }

  /**
   * Establish a connection to MongoDB server.
   *
   * @returns The connected MongoClient instance
   * @throws {Error} If MONGODB_URI environment variable is not defined
   */
  protected async doConnect(): Promise<MongoClient> {
    this.uri = process.env.MONGODB_URI;
    if (!this.uri) {
      throw new Error('MONGODB_URI is not defined in environment variables.');
    }
    const client = new MongoClient(this.uri);

    // Register error event handler to prevent process crash on connection errors
    client.on('error', (err) => {
      logger.error('MongoDB client error:', err.message);
    });

    // Register close event for logging
    client.on('close', () => {
      logger.error('MongoDB connection closed');
      this.dbInstance = null;
    });

    await client.connect();
    this.dbInstance = client.db();
    logger.error('MongoDB connection established');
    return client;
  }

  /**
   * Close the MongoDB client connection.
   *
   * @param client - The MongoClient instance to disconnect
   */
  protected async doDisconnect(client: MongoClient): Promise<void> {
    await client.close();
    this.dbInstance = null;
  }

  /**
   * Check if the MongoDB connection is still valid.
   *
   * @param client - The MongoClient instance to check
   * @returns True if the connection is valid, false otherwise
   */
  protected async isConnectionValid(client: MongoClient): Promise<boolean> {
    try {
      await client.db().admin().ping();
      return true;
    } catch {
      this.dbInstance = null;
      return false;
    }
  }

  /**
   * Get the MongoDB-specific operations interface.
   *
   * @returns This instance as MongoDbSpecificOperations
   */
  getOperations(): MongoDbSpecificOperations {
    return this;
  }

  /**
   * Create tool handlers for MCP integration.
   *
   * @returns Map of tool handlers for MongoDB operations
   */
  createToolHandlers(): ToolHandlerMap {
    return createMongoDbToolHandlers(this);
  }

  /**
   * Get the MongoDB database instance.
   *
   * @returns The MongoDB database instance
   * @throws {Error} If the database connection is not established
   *
   * @example
   * ```typescript
   * const db = mongo.getDb();
   * const collection = db.collection('users');
   * ```
   */
  getDb(): Db {
    if (!this.dbInstance) {
      throw new Error('MongoDB client not connected.');
    }
    return this.dbInstance;
  }

  /**
   * Get a collection from a specific database.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @returns The MongoDB collection instance
   */
  private async getCollection(dbName: string, collectionName: string): Promise<Collection<Document>> {
    const client = await this.ensureConnected();
    return client.db(dbName).collection(collectionName);
  }

  // ==================== Database Management ====================

  /**
   * List all databases on the MongoDB server.
   *
   * @returns An array of database information objects
   *
   * @example
   * ```typescript
   * const databases = await mongo.listDatabases();
   * databases.forEach(db => console.log(db.name));
   * ```
   */
  async listDatabases(): Promise<unknown> {
    const client = await this.ensureConnected();
    const adminDb = client.db().admin();
    const { databases } = await adminDb.listDatabases();
    return databases;
  }

  /**
   * List all collections in a database.
   *
   * @param dbName - Optional database name. If not provided, uses the current database
   * @returns An array of collection information objects
   *
   * @example
   * ```typescript
   * const collections = await mongo.listCollections('mydb');
   * ```
   */
  async listCollections(dbName?: string): Promise<unknown> {
    const client = await this.ensureConnected();
    const targetDb = dbName ? client.db(dbName) : this.getDb();
    const collections = await targetDb.listCollections().toArray();
    return collections;
  }

  /**
   * Drop (delete) a collection from a database.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name to drop
   * @returns An object indicating whether the operation was acknowledged
   *
   * @example
   * ```typescript
   * const result = await mongo.dropCollection('mydb', 'temp_data');
   * ```
   */
  async dropCollection(dbName: string, collectionName: string): Promise<unknown> {
    const collection = await this.getCollection(dbName, collectionName);
    const result = await collection.drop();
    return { acknowledged: result };
  }

  /**
   * Create an index on a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param fieldSpec - The index field specification
   * @param options - Optional index creation options
   * @returns The name of the created index
   *
   * @example
   * ```typescript
   * const indexName = await mongo.createIndex(
   *   'mydb',
   *   'users',
   *   { email: 1 },
   *   { unique: true }
   * );
   * ```
   */
  async createIndex(
    dbName: string,
    collectionName: string,
    fieldSpec: IndexSpecification,
    options?: Document
  ): Promise<string> {
    const collection = await this.getCollection(dbName, collectionName);
    const indexName = await collection.createIndex(fieldSpec, options);
    return indexName;
  }

  // ==================== Query Operations ====================

  /**
   * Find a single document in a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param filter - The query filter
   * @param options - Optional find options (projection, sort, etc.)
   * @returns The found document or null if not found
   *
   * @example
   * ```typescript
   * const user = await mongo.findOne(
   *   'mydb',
   *   'users',
   *   { email: 'john@example.com' }
   * );
   * ```
   */
  async findOne(
    dbName: string,
    collectionName: string,
    filter: Filter<Document>,
    options?: FindOptions<Document>
  ): Promise<Document | null> {
    const collection = await this.getCollection(dbName, collectionName);
    return collection.findOne(filter, options);
  }

  /**
   * Find multiple documents in a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param filter - The query filter
   * @param options - Optional find options (projection, sort, limit, skip, etc.)
   * @returns An array of matching documents
   *
   * @example
   * ```typescript
   * const users = await mongo.findMany(
   *   'mydb',
   *   'users',
   *   { active: true },
   *   { limit: 10, sort: { createdAt: -1 } }
   * );
   * ```
   */
  async findMany(
    dbName: string,
    collectionName: string,
    filter: Filter<Document>,
    options?: FindOptions<Document>
  ): Promise<Document[]> {
    const collection = await this.getCollection(dbName, collectionName);
    return collection.find(filter, options).toArray();
  }

  // ==================== Insert Operations ====================

  /**
   * Insert a single document into a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param doc - The document to insert
   * @returns An object containing the inserted document's ID
   *
   * @example
   * ```typescript
   * const result = await mongo.insertOne(
   *   'mydb',
   *   'users',
   *   { name: 'John', email: 'john@example.com' }
   * );
   * console.log(result.insertedId);
   * ```
   */
  async insertOne(dbName: string, collectionName: string, doc: Document): Promise<unknown> {
    const collection = await this.getCollection(dbName, collectionName);
    const result = await collection.insertOne(doc);
    return { insertedId: result.insertedId };
  }

  /**
   * Insert multiple documents into a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param docs - An array of documents to insert
   * @returns An object containing the inserted documents' IDs
   *
   * @example
   * ```typescript
   * const result = await mongo.insertMany('mydb', 'users', [
   *   { name: 'John', email: 'john@example.com' },
   *   { name: 'Jane', email: 'jane@example.com' }
   * ]);
   * ```
   */
  async insertMany(dbName: string, collectionName: string, docs: Document[]): Promise<unknown> {
    const collection = await this.getCollection(dbName, collectionName);
    const result = await collection.insertMany(docs);
    return { insertedIds: result.insertedIds };
  }

  // ==================== Update Operations ====================

  /**
   * Update a single document in a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param filter - The query filter to match the document to update
   * @param update - The update operations to apply
   * @returns An object containing matchedCount and modifiedCount
   *
   * @example
   * ```typescript
   * const result = await mongo.updateOne(
   *   'mydb',
   *   'users',
   *   { email: 'john@example.com' },
   *   { $set: { active: false } }
   * );
   * ```
   */
  async updateOne(
    dbName: string,
    collectionName: string,
    filter: Filter<Document>,
    update: UpdateFilter<Document>
  ): Promise<unknown> {
    const collection = await this.getCollection(dbName, collectionName);
    const result = await collection.updateOne(filter, update);
    return { matchedCount: result.matchedCount, modifiedCount: result.modifiedCount };
  }

  /**
   * Update multiple documents in a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param filter - The query filter to match documents to update
   * @param update - The update operations to apply
   * @returns An object containing matchedCount and modifiedCount
   *
   * @example
   * ```typescript
   * const result = await mongo.updateMany(
   *   'mydb',
   *   'users',
   *   { active: false },
   *   { $set: { deletedAt: new Date() } }
   * );
   * ```
   */
  async updateMany(
    dbName: string,
    collectionName: string,
    filter: Filter<Document>,
    update: UpdateFilter<Document>
  ): Promise<unknown> {
    const collection = await this.getCollection(dbName, collectionName);
    const result = await collection.updateMany(filter, update);
    return { matchedCount: result.matchedCount, modifiedCount: result.modifiedCount };
  }

  // ==================== Delete Operations ====================

  /**
   * Delete a single document from a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param filter - The query filter to match the document to delete
   * @returns An object containing the number of deleted documents
   *
   * @example
   * ```typescript
   * const result = await mongo.deleteOne(
   *   'mydb',
   *   'users',
   *   { email: 'john@example.com' }
   * );
   * console.log(`Deleted ${result.deletedCount} document(s)`);
   * ```
   */
  async deleteOne(dbName: string, collectionName: string, filter: Filter<Document>): Promise<unknown> {
    const collection = await this.getCollection(dbName, collectionName);
    const result = await collection.deleteOne(filter);
    return { deletedCount: result.deletedCount };
  }

  /**
   * Delete multiple documents from a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param filter - The query filter to match documents to delete
   * @returns An object containing the number of deleted documents
   *
   * @example
   * ```typescript
   * const result = await mongo.deleteMany(
   *   'mydb',
   *   'users',
   *   { active: false }
   * );
   * ```
   */
  async deleteMany(dbName: string, collectionName: string, filter: Filter<Document>): Promise<unknown> {
    const collection = await this.getCollection(dbName, collectionName);
    const result = await collection.deleteMany(filter);
    return { deletedCount: result.deletedCount };
  }

  // ==================== Aggregation Operations ====================

  /**
   * Execute an aggregation pipeline on a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param pipeline - An array of aggregation pipeline stages
   * @param options - Optional aggregation options
   * @returns An array of aggregation results
   *
   * @example
   * ```typescript
   * const results = await mongo.aggregate('mydb', 'orders', [
   *   { $match: { status: 'completed' } },
   *   { $group: { _id: '$customerId', total: { $sum: '$amount' } } },
   *   { $sort: { total: -1 } },
   *   { $limit: 10 }
   * ]);
   * ```
   */
  async aggregate(
    dbName: string,
    collectionName: string,
    pipeline: Document[],
    options?: AggregateOptions
  ): Promise<Document[]> {
    const collection = await this.getCollection(dbName, collectionName);
    return collection.aggregate(pipeline, options).toArray();
  }

  // ==================== Statistics & Index Operations ====================

  /**
   * Get statistics about a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @returns An object containing collection statistics (document count, size, indexes, etc.)
   *
   * @example
   * ```typescript
   * const stats = await mongo.collectionStats('mydb', 'users');
   * console.log(`Documents: ${stats.count}, Size: ${stats.size} bytes`);
   * ```
   */
  async collectionStats(dbName: string, collectionName: string): Promise<CollectionStats> {
    const client = await this.ensureConnected();
    const db = client.db(dbName);
    const stats = await db.command({ collStats: collectionName });
    return {
      ns: stats.ns,
      count: stats.count,
      size: stats.size,
      avgObjSize: stats.avgObjSize,
      storageSize: stats.storageSize,
      totalIndexSize: stats.totalIndexSize,
      indexSizes: stats.indexSizes,
      nindexes: stats.nindexes,
    };
  }

  /**
   * List all indexes on a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @returns An array of index information objects
   *
   * @example
   * ```typescript
   * const indexes = await mongo.listIndexes('mydb', 'users');
   * indexes.forEach(idx => console.log(idx.name));
   * ```
   */
  async listIndexes(dbName: string, collectionName: string): Promise<unknown> {
    const collection = await this.getCollection(dbName, collectionName);
    return collection.listIndexes().toArray();
  }

  /**
   * Count documents in a collection matching a filter.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param filter - Optional query filter to count matching documents
   * @returns The number of matching documents
   *
   * @example
   * ```typescript
   * const activeCount = await mongo.countDocuments(
   *   'mydb',
   *   'users',
   *   { active: true }
   * );
   * ```
   */
  async countDocuments(dbName: string, collectionName: string, filter?: Filter<Document>): Promise<number> {
    const collection = await this.getCollection(dbName, collectionName);
    return collection.countDocuments(filter || {});
  }

  /**
   * Get distinct values for a field across documents in a collection.
   *
   * @param dbName - The database name
   * @param collectionName - The collection name
   * @param field - The field name to get distinct values for
   * @param filter - Optional query filter to limit the documents
   * @returns An array of distinct values
   *
   * @example
   * ```typescript
   * const countries = await mongo.distinct(
   *   'mydb',
   *   'users',
   *   'country',
   *   { active: true }
   * );
   * ```
   */
  async distinct(
    dbName: string,
    collectionName: string,
    field: string,
    filter?: Filter<Document>
  ): Promise<unknown[]> {
    const collection = await this.getCollection(dbName, collectionName);
    return collection.distinct(field, filter || {});
  }

  // ==================== Connection Management ====================

  /**
   * List connection status with health check.
   *
   * Performs a health check with 5-second timeout to verify connection state.
   * Returns connection information including status and server details.
   *
   * @returns An array of connection information objects
   *
   * @example
   * ```typescript
   * const connections = await mongo.listConnections();
   * connections.forEach(conn => {
   *   console.log(`${conn.alias}: ${conn.status}`);
   * });
   * ```
   */
  async listConnections(): Promise<Array<{
    alias: string;
    uri: string;
    status: string;
    isConnected: boolean;
    server: { version?: string; host?: string } | null;
  }>> {
    const HEALTH_CHECK_TIMEOUT = 5000;
    let status = 'disconnected';
    let serverInfo: { version?: string; host?: string } | null = null;
    let isConnected = false;

    if (this.client) {
      try {
        // Health check with 5-second timeout
        const healthCheckPromise = this.client.db().admin().ping();
        const timeoutPromise = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Health check timeout')), HEALTH_CHECK_TIMEOUT)
        );

        await Promise.race([healthCheckPromise, timeoutPromise]);

        // Get server info
        const serverStatus = await this.client.db().admin().serverStatus();
        status = 'connected';
        isConnected = true;
        serverInfo = {
          version: serverStatus.version,
          host: serverStatus.host,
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

    return [{
      alias: 'default',
      uri: this.uri ? this.uri.replace(/\/\/[^:]+:[^@]+@/, '//***:***@') : 'not configured',
      status,
      isConnected,
      server: serverInfo,
    }];
  }
}

// Register MongoDB database type
registerDatabase(DatabaseType.MongoDB, MongoDbOperations);
