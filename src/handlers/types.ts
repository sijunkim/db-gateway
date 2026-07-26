/**
 * Type definitions for tool handlers and their arguments.
 *
 * @remarks
 * This module defines the core types for implementing tool handlers that process
 * tool invocations. Handlers are async functions that receive tool arguments
 * and return results, enabling the execution of database operations and other
 * functionality exposed through the MCP protocol.
 *
 * @packageDocumentation
 */

import { hasStringProperty } from '../utils/typeGuards';

/**
 * Arguments passed to a tool handler.
 *
 * @remarks
 * This interface represents the input parameters for a tool invocation.
 * The structure is intentionally flexible to accommodate different tool
 * requirements, with type validation performed through JSON Schema at runtime.
 *
 * @example
 * ```typescript
 * const args: ToolArguments = {
 *   query: 'SELECT * FROM users',
 *   limit: 10,
 *   params: ['active'],
 * };
 * ```
 */
export interface ToolArguments {
  /**
   * Map of argument names to their values.
   * Keys correspond to the parameter names defined in the tool's input schema.
   * Values can be of any type as specified by the schema.
   */
  readonly [key: string]: unknown;
}

/**
 * Handler function type for processing tool invocations.
 *
 * @remarks
 * Tool handlers are async functions that implement the actual logic for a tool.
 * They receive validated arguments and should return a result that can be
 * serialized and sent back to the MCP client. Handlers should throw errors
 * for exceptional conditions.
 *
 * @param args - The validated arguments for the tool invocation
 * @returns A promise that resolves to the tool's result (any serializable value)
 * @throws Error if the operation fails or arguments are invalid
 *
 * @example
 * ```typescript
 * const queryHandler: ToolHandler = async (args) => {
 *   const { query, limit } = args;
 *   const results = await executeQuery(query as string, limit as number);
 *   return { rows: results, count: results.length };
 * };
 * ```
 */
export type ToolHandler = (args: ToolArguments) => Promise<unknown>;

/**
 * Map of tool names to their handler functions.
 *
 * @remarks
 * This interface represents a registry of tool handlers, where each key is
 * a tool name (matching the tool definition) and each value is the handler
 * function that implements that tool's functionality. This structure enables
 * dynamic tool dispatch based on the invoked tool name.
 *
 * @example
 * ```typescript
 * const handlers: ToolHandlerMap = {
 *   'mysql_execute_query': async (args) => {
 *     return await executeMySQLQuery(args);
 *   },
 *   'mysql_list_tables': async () => {
 *     return await listMySQLTables();
 *   },
 * };
 * ```
 */
export interface ToolHandlerMap {
  /**
   * Map of tool names to their handler functions.
   * Each key should correspond to a registered tool's name.
   */
  [toolName: string]: ToolHandler;
}

/**
 * Extracts the optional alias parameter from tool arguments.
 *
 * @param args - The tool arguments object
 * @returns The alias string if present, otherwise undefined
 *
 * @example
 * ```typescript
 * const alias = getAlias({ alias: 'mydb', query: 'SELECT * FROM users' });
 * // Returns: 'mydb'
 * ```
 */
export function getAlias(args: ToolArguments): string | undefined {
  return hasStringProperty(args, 'alias') ? args.alias : undefined;
}
