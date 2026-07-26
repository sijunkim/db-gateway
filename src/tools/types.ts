/**
 * Type definitions for MCP (Model Context Protocol) tool definitions.
 *
 * @remarks
 * This module defines the structure of tools that can be registered and used
 * by the MCP server. Tools define their input schemas using JSON Schema format,
 * which provides validation and documentation for the expected parameters.
 *
 * @packageDocumentation
 */

/**
 * JSON Schema property definition for describing a single field.
 *
 * @remarks
 * This interface represents a JSON Schema property that can be used to validate
 * and describe tool input parameters. It supports common JSON Schema features
 * including type definitions, nested objects, arrays, and enumerations.
 *
 * @example
 * ```typescript
 * const stringProperty: JsonSchemaProperty = {
 *   type: 'string',
 *   description: 'User name',
 * };
 *
 * const arrayProperty: JsonSchemaProperty = {
 *   type: 'array',
 *   description: 'List of tags',
 *   items: { type: 'string' },
 * };
 * ```
 */
export interface JsonSchemaProperty {
  /**
   * The JSON Schema type(s) for this property.
   * Can be a single type or an array of types for union types.
   *
   * @example
   * ```typescript
   * type: 'string'
   * type: ['string', 'number']
   * ```
   */
  readonly type: string | readonly string[];

  /**
   * Human-readable description of what this property represents.
   * Used for documentation and tool usage hints.
   */
  readonly description?: string;

  /**
   * Schema definition for array items when type is 'array'.
   * Defines the structure of elements within the array.
   */
  readonly items?: JsonSchemaProperty;

  /**
   * Nested property definitions when type is 'object'.
   * Maps property names to their schema definitions.
   */
  readonly properties?: Readonly<Record<string, JsonSchemaProperty>>;

  /**
   * List of required property names for nested objects.
   * Only applies when this property is of type 'object'.
   */
  readonly required?: readonly string[];

  /**
   * List of allowed values for this property (enumeration).
   * Restricts the property to only accept values from this list.
   *
   * @example
   * ```typescript
   * enum: ['mysql', 'postgresql', 'mongodb']
   * ```
   */
  readonly enum?: readonly string[];

  /**
   * Default value for this property if not provided.
   * The type of this value should match the property's type.
   */
  readonly default?: unknown;
}

/**
 * JSON Schema for tool input parameters.
 *
 * @remarks
 * This interface defines the complete input schema for a tool, specifying
 * all parameters the tool accepts. The schema is always of type 'object'
 * at the root level, with individual parameters defined in the properties.
 *
 * @example
 * ```typescript
 * const schema: ToolInputSchema = {
 *   type: 'object',
 *   properties: {
 *     query: {
 *       type: 'string',
 *       description: 'SQL query to execute',
 *     },
 *     limit: {
 *       type: 'number',
 *       description: 'Maximum number of rows to return',
 *       default: 100,
 *     },
 *   },
 *   required: ['query'],
 * };
 * ```
 */
export interface ToolInputSchema {
  /**
   * Must be 'object' for tool input schemas.
   * All tool inputs are structured as objects with named parameters.
   */
  readonly type: 'object';

  /**
   * Map of parameter names to their schema definitions.
   * Each key represents a parameter name that the tool accepts.
   */
  readonly properties: Readonly<Record<string, JsonSchemaProperty>>;

  /**
   * List of required parameter names.
   * Parameters not in this list are considered optional.
   */
  readonly required?: readonly string[];
}

/**
 * Complete MCP tool definition.
 *
 * @remarks
 * A Tool represents a callable operation that can be invoked by the MCP client.
 * Each tool has a unique name, human-readable description, and a schema that
 * defines its input parameters. Tools are the primary mechanism for exposing
 * database operations through the MCP protocol.
 *
 * @example
 * ```typescript
 * const executeQueryTool: Tool = {
 *   name: 'mysql_execute_query',
 *   description: 'Execute a SQL query against MySQL database',
 *   inputSchema: {
 *     type: 'object',
 *     properties: {
 *       query: {
 *         type: 'string',
 *         description: 'SQL query to execute',
 *       },
 *       params: {
 *         type: 'array',
 *         description: 'Query parameters for prepared statements',
 *         items: { type: 'string' },
 *       },
 *     },
 *     required: ['query'],
 *   },
 * };
 * ```
 */
export interface Tool {
  /**
   * Unique identifier for the tool.
   * Should follow a naming convention like `{dbtype}_{operation}`.
   *
   * @example
   * ```typescript
   * name: 'mysql_execute_query'
   * name: 'mongodb_find_documents'
   * ```
   */
  readonly name: string;

  /**
   * Human-readable description of what the tool does.
   * Should clearly explain the tool's purpose and behavior.
   */
  readonly description: string;

  /**
   * JSON Schema defining the tool's input parameters.
   * Used for validation and generating documentation.
   */
  readonly inputSchema: ToolInputSchema;
}
