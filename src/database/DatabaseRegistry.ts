import { Database } from './Database';

/**
 * Type definition for a Database constructor.
 *
 * Represents a class constructor that takes no arguments and returns a Database instance.
 * This type is used for registering database implementations in the registry.
 *
 * @example
 * ```typescript
 * const MySqlConstructor: DatabaseConstructor = MySqlDatabase;
 * ```
 */
type DatabaseConstructor = new () => Database;

/**
 * Singleton registry for database implementations using the Registry pattern.
 *
 * This class decouples database creation from concrete implementations, allowing
 * database types to be registered dynamically at runtime. It provides a central
 * registry for all supported database types and handles instantiation.
 *
 * @remarks
 * This class implements the Singleton pattern to ensure only one registry instance
 * exists throughout the application lifecycle. Use {@link getInstance} to access
 * the singleton instance.
 *
 * The Registry pattern is used here to:
 * - Decouple database type strings from their implementations
 * - Allow dynamic registration of new database types
 * - Provide a single source of truth for supported database types
 * - Enable dependency inversion (depend on abstractions, not concrete types)
 *
 * @example
 * ```typescript
 * const registry = DatabaseRegistry.getInstance();
 * registry.register('mysql', MySqlDatabase);
 * const db = registry.create('mysql');
 * ```
 */
class DatabaseRegistry {
  private static instance: DatabaseRegistry;
  private readonly registry = new Map<string, DatabaseConstructor>();

  /**
   * Private constructor to enforce singleton pattern.
   *
   * @remarks
   * Use {@link getInstance} to obtain the singleton instance instead of
   * constructing directly.
   */
  private constructor() {}

  /**
   * Returns the singleton instance of the DatabaseRegistry.
   *
   * Creates the instance on first call (lazy initialization), then returns
   * the same instance on subsequent calls.
   *
   * @returns The singleton DatabaseRegistry instance
   *
   * @example
   * ```typescript
   * const registry = DatabaseRegistry.getInstance();
   * ```
   */
  static getInstance(): DatabaseRegistry {
    if (!DatabaseRegistry.instance) {
      DatabaseRegistry.instance = new DatabaseRegistry();
    }
    return DatabaseRegistry.instance;
  }

  /**
   * Registers a database implementation with a type identifier.
   *
   * Associates a database type string (e.g., 'mysql', 'mongodb') with its
   * corresponding constructor. If a type is already registered, it will be
   * overwritten with the new constructor.
   *
   * @param type - Unique identifier for the database type (case-sensitive)
   * @param constructor - Constructor function for the database implementation
   *
   * @example
   * ```typescript
   * registry.register('mysql', MySqlDatabase);
   * registry.register('postgresql', PostgreSqlDatabase);
   * ```
   */
  register(type: string, constructor: DatabaseConstructor): void {
    this.registry.set(type, constructor);
  }

  /**
   * Creates a new database instance by type identifier.
   *
   * Looks up the registered constructor for the given type and instantiates it.
   * Each call creates a new instance - no caching or pooling is performed.
   *
   * @param type - The database type identifier to instantiate
   * @returns A new Database instance of the requested type
   * @throws {Error} If the database type is not registered
   *
   * @example
   * ```typescript
   * try {
   *   const db = registry.create('mysql');
   *   await db.connect();
   * } catch (error) {
   *   console.error('Failed to create database:', error.message);
   * }
   * ```
   */
  create(type: string): Database {
    const Constructor = this.registry.get(type);
    if (!Constructor) {
      const available = Array.from(this.registry.keys()).join(', ');
      throw new Error(
        `Unsupported database type: ${type}. Available types: ${available || 'none'}`
      );
    }
    return new Constructor();
  }

  /**
   * Checks if a database type is registered.
   *
   * @param type - The database type identifier to check
   * @returns `true` if the type is registered, `false` otherwise
   *
   * @example
   * ```typescript
   * if (registry.has('mysql')) {
   *   const db = registry.create('mysql');
   * }
   * ```
   */
  has(type: string): boolean {
    return this.registry.has(type);
  }

  /**
   * Returns an array of all registered database type identifiers.
   *
   * The order of types in the array is not guaranteed. Useful for displaying
   * available database types to users or for validation purposes.
   *
   * @returns Array of registered database type strings
   *
   * @example
   * ```typescript
   * const types = registry.getRegisteredTypes();
   * console.log('Supported databases:', types.join(', '));
   * // Output: "Supported databases: mysql, postgresql, mongodb, redis"
   * ```
   */
  getRegisteredTypes(): string[] {
    return Array.from(this.registry.keys());
  }
}

/**
 * Internal singleton instance of the database registry.
 * Use {@link registerDatabase} and {@link createDatabase} wrapper functions instead.
 *
 * @internal
 */
const databaseRegistry = DatabaseRegistry.getInstance();

/**
 * Helper function to register a database implementation.
 *
 * This is a convenience wrapper around `databaseRegistry.register()` that provides
 * a more functional API for registration. Particularly useful for module-level
 * side-effect registrations.
 *
 * @param type - Unique identifier for the database type
 * @param constructor - Constructor function for the database implementation
 *
 * @example
 * ```typescript
 * // In MySqlDatabase.ts
 * import { registerDatabase } from './DatabaseRegistry';
 *
 * class MySqlDatabase implements Database {
 *   // ... implementation
 * }
 *
 * // Self-register on module load
 * registerDatabase('mysql', MySqlDatabase);
 * ```
 */
export function registerDatabase(type: string, constructor: DatabaseConstructor): void {
  databaseRegistry.register(type, constructor);
}

/**
 * Helper function to create a database instance by type.
 *
 * This is a convenience wrapper around `databaseRegistry.create()` that provides
 * a more functional API. Delegates to the registry to instantiate the appropriate
 * database implementation.
 *
 * @param type - The database type identifier to instantiate
 * @returns A new Database instance of the requested type
 * @throws {Error} If the database type is not registered
 *
 * @example
 * ```typescript
 * import { createDatabase } from './DatabaseRegistry';
 *
 * const mysql = createDatabase('mysql');
 * await mysql.connect();
 *
 * const mongo = createDatabase('mongodb');
 * await mongo.connect();
 * ```
 */
export function createDatabase(type: string): Database {
  return databaseRegistry.create(type);
}
