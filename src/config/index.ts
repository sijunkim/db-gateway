/**
 * Database Configuration Module
 *
 * @remarks
 * This module provides utilities for parsing and retrieving database configuration
 * from environment variables. It supports multiple database types and flexible
 * configuration formats.
 *
 * Key features:
 * - Parses DBS environment variable in array or comma-separated format
 * - Caches parsed database types for performance
 * - Re-exports connection string utilities for MySQL, PostgreSQL, and Redis
 *
 * @module config
 */

import { logger } from '../utils/logger';

// Re-export connection string utilities
export * from './connectionString';

/**
 * Parses the DBS environment variable to extract database type identifiers.
 *
 * @remarks
 * This function supports two configuration formats:
 *
 * **Array format** (with square brackets):
 * - Single quotes: `DBS=['mysql', 'redis', 'mongodb']`
 * - Double quotes: `DBS=["mysql", "redis", "mongodb"]`
 * - Mixed quotes: `DBS=['mysql', "redis"]`
 *
 * **Comma-separated format** (without brackets):
 * - Simple list: `DBS=mysql,redis,mongodb`
 * - With spaces: `DBS=mysql, redis, mongodb`
 *
 * The function automatically:
 * - Trims whitespace from each database type
 * - Removes empty entries
 * - Falls back to comma-separated parsing if array format parsing fails
 *
 * @returns Array of database type strings (e.g., ['mysql', 'redis', 'postgresql'])
 *          Returns an empty array if DBS is not set or is empty
 *
 * @example
 * ```typescript
 * // Array format
 * process.env.DBS = "['mysql', 'redis']";
 * const types = parseDatabaseTypes();
 * // Returns: ['mysql', 'redis']
 *
 * // Comma-separated format
 * process.env.DBS = "mysql,redis,postgresql";
 * const types = parseDatabaseTypes();
 * // Returns: ['mysql', 'redis', 'postgresql']
 *
 * // Empty or unset
 * process.env.DBS = "";
 * const types = parseDatabaseTypes();
 * // Returns: []
 * ```
 */
export function parseDatabaseTypes(): string[] {
  const dbsEnv = process.env.DBS;

  if (!dbsEnv) {
    return [];
  }

  const trimmed = dbsEnv.trim();

  // Check if it's array format: ['mysql', 'redis'] or ["mysql", "redis"]
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      // Remove brackets and parse
      const content = trimmed.slice(1, -1);

      // Handle empty array
      if (!content.trim()) {
        return [];
      }

      // Split by comma and clean up quotes
      return content
        .split(',')
        .map((item) => item.trim().replace(/^['"]|['"]$/g, ''))
        .filter((item) => item.length > 0);
    } catch {
      logger.error('Failed to parse DBS as array format, falling back to comma-separated');
    }
  }

  // Fallback to comma-separated format
  return trimmed
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

/**
 * Cached array of parsed database types.
 *
 * @remarks
 * This cache improves performance by avoiding repeated parsing of the DBS
 * environment variable. It is populated on the first call to {@link getDatabaseTypes}
 * and remains valid for the lifetime of the process.
 *
 * @internal
 */
let cachedDbTypes: string[] | null = null;

/**
 * Retrieves the list of database types from environment configuration with caching.
 *
 * @remarks
 * This function provides a cached version of {@link parseDatabaseTypes} to avoid
 * repeated parsing of environment variables. The result is cached after the first
 * call and reused for subsequent calls.
 *
 * This is the recommended function to use throughout the application for retrieving
 * database types, as it provides better performance than calling parseDatabaseTypes
 * directly.
 *
 * **Important**: Since the result is cached, changes to the DBS environment variable
 * after the first call will not be reflected. If you need to re-read the environment
 * variable, restart the application.
 *
 * @returns Cached array of database type strings
 *
 * @example
 * ```typescript
 * // First call parses and caches the result
 * const types1 = getDatabaseTypes();
 * // Subsequent calls return the cached result
 * const types2 = getDatabaseTypes();
 * // types1 === types2 (same array reference)
 * ```
 *
 * @see {@link parseDatabaseTypes} for the underlying parsing logic
 */
export function getDatabaseTypes(): string[] {
  if (cachedDbTypes === null) {
    cachedDbTypes = parseDatabaseTypes();
  }
  return cachedDbTypes;
}
