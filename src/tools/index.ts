/**
 * Central export point for all tool definitions and registry utilities.
 *
 * @remarks
 * This module aggregates tool definitions from all database implementations
 * and provides them through a unified interface. It follows the Registry pattern
 * where database-specific tool definitions are registered during module import,
 * and then retrieved based on the configured database types.
 *
 * The architecture supports automatic discovery - when new database tool modules
 * are added and imported here, their tools become automatically available without
 * modifying downstream code.
 *
 * @packageDocumentation
 */

import { Tool } from './types';
import { toolRegistry } from './ToolRegistry';
import { getDatabaseTypes } from '../config';

// Import all tool definition modules to trigger their registration
// Each module registers its tools with the toolRegistry during initialization
import './mysql/index';
import './mongodb/index';
import './redis/index';
import './redshift/index';
import './elasticsearch/index';
import './postgresql/index';
import './dynamodb/index';
import './kafka/index';

/**
 * Retrieves tool definitions for all configured database types.
 *
 * @returns Array of all tool definitions for configured databases
 *
 * @remarks
 * This function queries the configuration to determine which database types
 * are enabled, then retrieves the corresponding tool definitions from the
 * registry. This approach ensures only tools for configured databases are
 * exposed to the MCP server.
 *
 * The function uses the registry pattern - tool definitions are automatically
 * available when their definition modules are imported, making the system
 * easily extensible.
 *
 * @example
 * ```typescript
 * // If config specifies ['mysql', 'postgresql']
 * const tools = getToolDefinitions();
 * // Returns combined array of MySQL and PostgreSQL tools
 * ```
 *
 * @internal
 */
function getToolDefinitions(): readonly Tool[] {
  const dbTypes = getDatabaseTypes();
  return toolRegistry.getToolsForTypes(dbTypes);
}

/**
 * Pre-computed array of all tool definitions for configured database types.
 *
 * @remarks
 * This constant is evaluated at module import time, caching the tool definitions
 * based on the current configuration. This approach provides optimal performance
 * for repeated access to tool definitions, as the registry lookup and array
 * construction happens only once.
 *
 * The value is a snapshot of available tools at initialization time. If you need
 * to dynamically update tools after initialization, access the toolRegistry directly.
 *
 * @example
 * ```typescript
 * import { toolDefinitions } from './tools';
 *
 * // Use in MCP server initialization
 * server.registerTools(toolDefinitions);
 * ```
 */
export const toolDefinitions = getToolDefinitions();
