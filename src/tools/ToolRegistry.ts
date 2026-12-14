/**
 * Registry for managing MCP tool definitions.
 *
 * @remarks
 * This module implements the Registry pattern for managing tool definitions
 * across different database types. It provides a centralized location for
 * registering and retrieving tool definitions, enabling loose coupling between
 * tool providers and consumers.
 *
 * @packageDocumentation
 */

import { Tool } from './types';
import { DatabaseType } from '../database/types';

/**
 * Singleton registry for managing tool definitions by database type.
 *
 * @remarks
 * The ToolRegistry implements the Singleton pattern to ensure a single source
 * of truth for all tool definitions. Database implementations register their
 * tools with the registry during initialization, and the registry provides
 * methods to query tools by database type.
 *
 * This design enables:
 * - Decoupling of tool registration from usage
 * - Dynamic tool discovery based on configured database types
 * - Centralized management of all tool definitions
 *
 * @example
 * ```typescript
 * // Register tools for a database type
 * const registry = ToolRegistry.getInstance();
 * registry.register('mysql', mysqlTools);
 *
 * // Retrieve tools for specific database types
 * const tools = registry.getToolsForTypes(['mysql', 'postgresql']);
 * ```
 */
class ToolRegistry {
  /**
   * The singleton instance of the ToolRegistry.
   * Lazily initialized on first access.
   */
  private static instance: ToolRegistry;

  /**
   * Internal storage mapping database types to their tool definitions.
   * Uses Map for efficient lookups and guaranteed insertion order.
   */
  private readonly registry = new Map<string, readonly Tool[]>();

  /**
   * Private constructor enforces singleton pattern.
   * Use getInstance() to obtain the registry instance.
   */
  private constructor() {}

  /**
   * Gets the singleton instance of the ToolRegistry.
   *
   * @returns The singleton ToolRegistry instance
   *
   * @remarks
   * This method implements lazy initialization - the instance is created
   * only when first requested. Subsequent calls return the same instance.
   *
   * @example
   * ```typescript
   * const registry = ToolRegistry.getInstance();
   * ```
   */
  public static getInstance(): ToolRegistry {
    if (!ToolRegistry.instance) {
      ToolRegistry.instance = new ToolRegistry();
    }
    return ToolRegistry.instance;
  }

  /**
   * Registers tool definitions for a specific database type.
   *
   * @param dbType - Database type identifier (e.g., 'mysql', 'mongodb', 'postgresql')
   * @param tools - Array of tool definitions for this database type
   *
   * @remarks
   * If tools are already registered for the given database type, they will be
   * replaced. This allows for dynamic reconfiguration if needed.
   *
   * @example
   * ```typescript
   * const mysqlTools: Tool[] = [
   *   {
   *     name: 'mysql_execute_query',
   *     description: 'Execute SQL query',
   *     inputSchema: { type: 'object', properties: {} },
   *   },
   * ];
   * registry.register('mysql', mysqlTools);
   * ```
   */
  public register(dbType: string, tools: readonly Tool[]): void {
    this.registry.set(dbType, tools);
  }

  /**
   * Retrieves tool definitions for a specific database type.
   *
   * @param dbType - Database type identifier
   * @returns Array of tool definitions, or empty array if database type not registered
   *
   * @remarks
   * Returns an empty array rather than undefined to simplify iteration logic
   * in calling code. Callers don't need to check for null/undefined.
   *
   * @example
   * ```typescript
   * const mysqlTools = registry.getTools('mysql');
   * console.log(`Found ${mysqlTools.length} MySQL tools`);
   * ```
   */
  public getTools(dbType: string): readonly Tool[] {
    return this.registry.get(dbType) ?? [];
  }

  /**
   * Retrieves all tool definitions for multiple database types.
   *
   * @param dbTypes - Array of database type identifiers
   * @returns Combined array of all tool definitions from the specified types
   *
   * @remarks
   * This method is useful when you need tools for all configured database types.
   * Tools are returned in the order of the input database types. If a database
   * type has no registered tools, it is silently skipped.
   *
   * @example
   * ```typescript
   * const allTools = registry.getToolsForTypes(['mysql', 'postgresql', 'mongodb']);
   * // Returns combined array of all tools from these three database types
   * ```
   */
  public getToolsForTypes(dbTypes: readonly string[]): readonly Tool[] {
    const tools: Tool[] = [];
    for (const dbType of dbTypes) {
      const dbTools = this.registry.get(dbType);
      if (dbTools) {
        tools.push(...dbTools);
      }
    }
    return tools;
  }

  /**
   * Checks if a database type has registered tools.
   *
   * @param dbType - Database type identifier to check
   * @returns True if the database type has registered tools, false otherwise
   *
   * @remarks
   * Use this method to check for tool availability before attempting to
   * retrieve or use tools for a specific database type.
   *
   * @example
   * ```typescript
   * if (registry.has('mysql')) {
   *   const tools = registry.getTools('mysql');
   *   // Use the tools...
   * }
   * ```
   */
  public has(dbType: string): boolean {
    return this.registry.has(dbType);
  }

  /**
   * Gets all registered database type identifiers.
   *
   * @returns Array of all database types that have registered tools
   *
   * @remarks
   * This method is useful for discovering which database types are available
   * in the current configuration. The order matches the insertion order.
   *
   * @example
   * ```typescript
   * const types = registry.getRegisteredTypes();
   * console.log(`Registered database types: ${types.join(', ')}`);
   * ```
   */
  public getRegisteredTypes(): readonly string[] {
    return Array.from(this.registry.keys());
  }
}

/**
 * Singleton instance of the ToolRegistry for global access.
 *
 * @remarks
 * This is the primary export for accessing the tool registry. Use this
 * instance throughout your application to register and retrieve tools.
 *
 * @example
 * ```typescript
 * import { toolRegistry } from './ToolRegistry';
 *
 * // Register tools
 * toolRegistry.register('mysql', mysqlTools);
 *
 * // Retrieve tools
 * const tools = toolRegistry.getTools('mysql');
 * ```
 */
export const toolRegistry = ToolRegistry.getInstance();

/**
 * Helper function for registering tools with the global registry.
 *
 * @param dbType - Database type identifier (e.g., 'mysql', 'mongodb')
 * @param tools - Array of tool definitions to register
 *
 * @remarks
 * This is a convenience function that delegates to the singleton registry.
 * It provides a simpler API for the common task of registering tools.
 *
 * @example
 * ```typescript
 * import { registerTools } from './ToolRegistry';
 *
 * const mysqlTools: Tool[] = [
 *   // ... tool definitions
 * ];
 *
 * registerTools(DatabaseType.MySQL, mysqlTools);
 * ```
 */
export function registerTools(dbType: DatabaseType | string, tools: readonly Tool[]): void {
  toolRegistry.register(dbType, tools);
}

/**
 * Adds the connection `alias` parameter to every tool in a set.
 *
 * @param tools - Tool definitions to augment
 * @param connectionAliasDescription - Description shown to the agent for the `alias` parameter
 * @returns The same tools, each with `alias` declared first in its input schema
 *
 * @remarks
 * Handlers read the connection alias with `getAlias(args)` regardless of whether the
 * tool declared it, so an engine whose schemas omit `alias` silently serves every call
 * from the default connection — the agent has no way to name the instance it wants.
 * Declaring it per tool is the same three lines repeated dozens of times per engine and
 * is easy to miss on a new tool, so it is applied once at registration instead.
 *
 * Tools that already declare `alias` are returned untouched, which keeps this safe to
 * apply to an engine that declares it by hand. `*_list_connections` is skipped as well:
 * it enumerates every configured connection, so naming one is meaningless, and its
 * handler takes no arguments — declaring `alias` there would be a parameter the agent
 * can pass and the server silently ignores.
 *
 * @example
 * ```typescript
 * export const kafkaToolDefinitions: readonly Tool[] = withConnectionAlias(
 *   [ ...tool definitions... ],
 *   'Kafka connection alias (optional, uses default if omitted)',
 * );
 * ```
 */
export function withConnectionAlias(
  tools: readonly Tool[],
  connectionAliasDescription: string,
): readonly Tool[] {
  return tools.map((tool) => {
    if ('alias' in tool.inputSchema.properties || tool.name.endsWith('_list_connections')) {
      return tool;
    }
    return {
      ...tool,
      inputSchema: {
        ...tool.inputSchema,
        properties: {
          alias: { type: 'string', description: connectionAliasDescription },
          ...tool.inputSchema.properties,
        },
      },
    };
  });
}
