import { Document, Filter, UpdateFilter, FindOptions, AggregateOptions, IndexSpecification } from 'mongodb';
import { MongoDbSpecificOperations } from '../../database/mongodb/MongoDbSpecificOperations';
import { hasProperty, hasStringProperty } from '../../utils/typeGuards';
import { ToolArguments, ToolHandlerMap } from '../types';

/**
 * Creates a map of MongoDB tool handlers that handle various MongoDB operations.
 *
 * This factory function generates handlers for MongoDB-specific operations including:
 * - Database management (list databases)
 * - Collection management (list, drop, create index)
 * - Document CRUD operations (find, insert, update, delete)
 * - Batch operations (insertMany, updateMany, deleteMany)
 * - Aggregation pipeline execution
 * - Statistics and index information
 *
 * @param operations - The MongoDbSpecificOperations instance that provides MongoDB functionality
 * @returns A map of tool names to their corresponding handler functions
 *
 * @example
 * ```typescript
 * const operations = new MongoDbSpecificOperations(mongoClient);
 * const handlers = createMongoDbToolHandlers(operations);
 *
 * // Execute a handler
 * const result = await handlers.mongodb_find_one({
 *   dbName: 'myapp',
 *   collectionName: 'users',
 *   filter: { email: 'user@example.com' }
 * });
 * ```
 */
export function createMongoDbToolHandlers(operations: MongoDbSpecificOperations): ToolHandlerMap {
  return {
    mongodb_list_databases: () => operations.listDatabases(),

    mongodb_list_collections: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      return operations.listCollections(args.dbName);
    },

    mongodb_drop_collection: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      return operations.dropCollection(args.dbName, args.collectionName);
    },

    mongodb_create_index: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasProperty(args, 'fieldSpec')) {
        throw new Error('Argument \'fieldSpec\' is required.');
      }
      return operations.createIndex(
        args.dbName,
        args.collectionName,
        args.fieldSpec as IndexSpecification,
        hasProperty(args, 'options') ? (args.options as Document) : undefined,
      );
    },

    mongodb_find_one: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasProperty(args, 'filter')) {
        throw new Error('Argument \'filter\' is required.');
      }
      return operations.findOne(
        args.dbName,
        args.collectionName,
        args.filter as Filter<Document>,
        hasProperty(args, 'options') ? (args.options as FindOptions<Document>) : undefined,
      );
    },

    mongodb_find_many: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasProperty(args, 'filter')) {
        throw new Error('Argument \'filter\' is required.');
      }
      return operations.findMany(
        args.dbName,
        args.collectionName,
        args.filter as Filter<Document>,
        hasProperty(args, 'options') ? (args.options as FindOptions<Document>) : undefined,
      );
    },

    mongodb_insert_one: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasProperty(args, 'doc')) {
        throw new Error('Argument \'doc\' is required.');
      }
      return operations.insertOne(args.dbName, args.collectionName, args.doc as Document);
    },

    mongodb_insert_many: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasProperty(args, 'docs')) {
        throw new Error('Argument \'docs\' is required.');
      }
      return operations.insertMany(args.dbName, args.collectionName, args.docs as Document[]);
    },

    mongodb_update_one: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasProperty(args, 'filter')) {
        throw new Error('Argument \'filter\' is required.');
      }
      if (!hasProperty(args, 'update')) {
        throw new Error('Argument \'update\' is required.');
      }
      return operations.updateOne(
        args.dbName,
        args.collectionName,
        args.filter as Filter<Document>,
        args.update as UpdateFilter<Document>,
      );
    },

    mongodb_update_many: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasProperty(args, 'filter')) {
        throw new Error('Argument \'filter\' is required.');
      }
      if (!hasProperty(args, 'update')) {
        throw new Error('Argument \'update\' is required.');
      }
      return operations.updateMany(
        args.dbName,
        args.collectionName,
        args.filter as Filter<Document>,
        args.update as UpdateFilter<Document>,
      );
    },

    mongodb_delete_one: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasProperty(args, 'filter')) {
        throw new Error('Argument \'filter\' is required.');
      }
      return operations.deleteOne(args.dbName, args.collectionName, args.filter as Filter<Document>);
    },

    mongodb_delete_many: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasProperty(args, 'filter')) {
        throw new Error('Argument \'filter\' is required.');
      }
      return operations.deleteMany(args.dbName, args.collectionName, args.filter as Filter<Document>);
    },

    mongodb_aggregate: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasProperty(args, 'pipeline')) {
        throw new Error('Argument \'pipeline\' is required.');
      }
      return operations.aggregate(
        args.dbName,
        args.collectionName,
        args.pipeline as Document[],
        hasProperty(args, 'options') ? (args.options as AggregateOptions) : undefined,
      );
    },

    // Statistics & Index Operations
    mongodb_collection_stats: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      return operations.collectionStats(args.dbName, args.collectionName);
    },

    mongodb_list_indexes: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      return operations.listIndexes(args.dbName, args.collectionName);
    },

    mongodb_count: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      const filter = hasProperty(args, 'filter') ? (args.filter as Filter<Document>) : undefined;
      return operations.countDocuments(args.dbName, args.collectionName, filter);
    },

    mongodb_distinct: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'dbName')) {
        throw new Error('Argument \'dbName\' must be a string.');
      }
      if (!hasStringProperty(args, 'collectionName')) {
        throw new Error('Argument \'collectionName\' must be a string.');
      }
      if (!hasStringProperty(args, 'field')) {
        throw new Error('Argument \'field\' must be a string.');
      }
      const filter = hasProperty(args, 'filter') ? (args.filter as Filter<Document>) : undefined;
      return operations.distinct(args.dbName, args.collectionName, args.field, filter);
    },
  };
}
