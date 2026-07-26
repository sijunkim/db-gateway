import {
  Db,
  Document,
  Filter,
  UpdateFilter,
  FindOptions,
  AggregateOptions,
  IndexSpecification,
} from 'mongodb';

/**
 * Defines the interface for MongoDB-specific database operations.
 *
 * This interface provides comprehensive MongoDB operations including
 * database and collection management, CRUD operations, aggregation,
 * indexing, and statistics retrieval.
 */
export interface MongoDbSpecificOperations {
  // ==================== Database Access ====================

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
  getDb(): Db;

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
  listDatabases(): Promise<unknown>;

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
  listCollections(dbName?: string): Promise<unknown>;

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
  dropCollection(dbName: string, collectionName: string): Promise<unknown>;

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
  createIndex(
    dbName: string,
    collectionName: string,
    fieldSpec: IndexSpecification,
    options?: Document
  ): Promise<string>;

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
  findOne(
    dbName: string,
    collectionName: string,
    filter: Filter<Document>,
    options?: FindOptions<Document>
  ): Promise<Document | null>;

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
  findMany(
    dbName: string,
    collectionName: string,
    filter: Filter<Document>,
    options?: FindOptions<Document>
  ): Promise<Document[]>;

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
  insertOne(dbName: string, collectionName: string, doc: Document): Promise<unknown>;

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
  insertMany(dbName: string, collectionName: string, docs: Document[]): Promise<unknown>;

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
  updateOne(
    dbName: string,
    collectionName: string,
    filter: Filter<Document>,
    update: UpdateFilter<Document>
  ): Promise<unknown>;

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
  updateMany(
    dbName: string,
    collectionName: string,
    filter: Filter<Document>,
    update: UpdateFilter<Document>
  ): Promise<unknown>;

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
  deleteOne(dbName: string, collectionName: string, filter: Filter<Document>): Promise<unknown>;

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
  deleteMany(dbName: string, collectionName: string, filter: Filter<Document>): Promise<unknown>;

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
  aggregate(
    dbName: string,
    collectionName: string,
    pipeline: Document[],
    options?: AggregateOptions
  ): Promise<Document[]>;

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
  collectionStats(dbName: string, collectionName: string): Promise<unknown>;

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
  listIndexes(dbName: string, collectionName: string): Promise<unknown>;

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
  countDocuments(dbName: string, collectionName: string, filter?: Filter<Document>): Promise<number>;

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
  distinct(
    dbName: string,
    collectionName: string,
    field: string,
    filter?: Filter<Document>
  ): Promise<unknown[]>;
}
