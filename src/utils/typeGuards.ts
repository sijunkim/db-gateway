/**
 * Type guard utilities for runtime type checking.
 *
 * @remarks
 * This module provides type-safe runtime validation functions that help TypeScript
 * narrow types based on property existence and value types. These guards are
 * essential for safely working with unknown or loosely-typed data.
 *
 * @packageDocumentation
 */

/**
 * Checks if an object has a specific property.
 *
 * @remarks
 * This type guard allows TypeScript to narrow the type of an object to include
 * the specified property. It performs runtime validation to ensure type safety
 * when accessing dynamic properties.
 *
 * @template T - The type of the object being checked
 * @template K - The property key type (must extend PropertyKey)
 * @param obj - The object to check for the property
 * @param key - The property key to look for
 * @returns True if the object has the property, false otherwise
 *
 * @example
 * ```typescript
 * const data: unknown = { name: 'John', age: 30 };
 * if (hasProperty(data, 'name')) {
 *   // TypeScript now knows data has a 'name' property
 *   console.log(data.name); // Type-safe access
 * }
 * ```
 */
export function hasProperty<T, K extends PropertyKey>(
  obj: T,
  key: K
): obj is T & Record<K, unknown> {
  return typeof obj === 'object' && obj !== null && key in obj;
}

/**
 * Checks if an object has a specific property and that property's value is a string.
 *
 * @remarks
 * This is a more specific type guard that not only checks for property existence
 * but also validates that the property value is of type string. This is useful
 * when working with API responses or user input where you need to ensure both
 * the presence and type of a property.
 *
 * @template T - The string literal type for the property name
 * @param obj - The object to check (can be any unknown value)
 * @param prop - The property name to look for (as a string literal)
 * @returns True if the object has the property and its value is a string
 *
 * @example
 * ```typescript
 * const response: unknown = await fetch('/api/user');
 * if (hasStringProperty(response, 'username')) {
 *   // TypeScript knows response has a username property of type string
 *   console.log(response.username.toUpperCase()); // Type-safe string method
 * }
 * ```
 */
export function hasStringProperty<T extends string>(
  obj: unknown,
  prop: T
): obj is { [K in T]: string } {
  return (
    typeof obj === 'object' &&
    obj !== null &&
    prop in obj &&
    typeof (obj as Record<string, unknown>)[prop] === 'string'
  );
}
