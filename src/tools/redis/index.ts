import { Tool } from '../types';
import { registerTools } from '../ToolRegistry';
import { DatabaseType } from '../../database/types';

/**
 * Reusable alias property definition for Redis connection identification.
 * Allows specifying an optional connection alias, defaulting to the default connection if omitted.
 */
const aliasProperty = {
  alias: {
    type: 'string',
    description: 'Redis connection alias (optional, uses default if omitted)',
  },
} as const;

/**
 * Redis tool definitions for the DB Gateway MCP server.
 * Provides comprehensive Redis database operations including:
 * - String operations (GET, SET, DEL, INCR, DECR)
 * - Hash operations (HGET, HSET, HGETALL, HDEL)
 * - List operations (LPUSH, RPUSH, LPOP, RPOP, LRANGE)
 * - Set operations (SADD, SREM, SMEMBERS, SISMEMBER)
 * - Sorted set operations (ZADD, ZRANGE, ZREM)
 * - General operations (KEYS, EXPIRE, TTL, FLUSHDB, FLUSHALL)
 * - Server and info operations (INFO, DBSIZE, TYPE, SCAN)
 * - Connection management
 *
 * @example
 * ```typescript
 * // Set a value
 * await executeTool('redis_set', {
 *   key: 'user:123',
 *   value: 'John Doe'
 * });
 *
 * // Get a value
 * const value = await executeTool('redis_get', {
 *   key: 'user:123'
 * });
 * ```
 */
export const redisToolDefinitions: readonly Tool[] = [
  // String Operations
  {
    name: 'redis_get',
    description: 'Get the value of a string key in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The key to retrieve' },
      },
      required: ['key'],
    },
  },
  {
    name: 'redis_set',
    description: 'Set the string value of a key in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The key to set' },
        value: { type: 'string', description: 'The value to set' },
        options: { type: 'object', description: 'Optional SET options (e.g., EX, PX, NX, XX)' },
      },
      required: ['key', 'value'],
    },
  },
  {
    name: 'redis_del',
    description: 'Delete one or more keys from Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        keys: { type: 'array', items: { type: 'string' }, description: 'Keys to delete' },
      },
      required: ['keys'],
    },
  },
  {
    name: 'redis_incr',
    description: 'Increment the integer value of a key by one in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The key to increment' },
      },
      required: ['key'],
    },
  },
  {
    name: 'redis_decr',
    description: 'Decrement the integer value of a key by one in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The key to decrement' },
      },
      required: ['key'],
    },
  },

  // Hash Operations
  {
    name: 'redis_hget',
    description: 'Get the value of a hash field in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The hash key' },
        field: { type: 'string', description: 'The field to retrieve' },
      },
      required: ['key', 'field'],
    },
  },
  {
    name: 'redis_hset',
    description: 'Set the string value of a hash field in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The hash key' },
        field: { type: 'string', description: 'The field to set' },
        value: { type: 'string', description: 'The value to set' },
      },
      required: ['key', 'field', 'value'],
    },
  },
  {
    name: 'redis_hgetall',
    description: 'Get all fields and values of a hash in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The hash key' },
      },
      required: ['key'],
    },
  },
  {
    name: 'redis_hdel',
    description: 'Delete one or more hash fields from Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The hash key' },
        fields: { type: 'array', items: { type: 'string' }, description: 'Fields to delete' },
      },
      required: ['key', 'fields'],
    },
  },

  // List Operations
  {
    name: 'redis_lpush',
    description: 'Prepend one or multiple values to a list in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The list key' },
        elements: { type: 'array', items: { type: 'string' }, description: 'Elements to prepend' },
      },
      required: ['key', 'elements'],
    },
  },
  {
    name: 'redis_rpush',
    description: 'Append one or multiple values to a list in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The list key' },
        elements: { type: 'array', items: { type: 'string' }, description: 'Elements to append' },
      },
      required: ['key', 'elements'],
    },
  },
  {
    name: 'redis_lpop',
    description: 'Remove and get the first element in a list in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The list key' },
      },
      required: ['key'],
    },
  },
  {
    name: 'redis_rpop',
    description: 'Remove and get the last element in a list in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The list key' },
      },
      required: ['key'],
    },
  },
  {
    name: 'redis_lrange',
    description: 'Get a range of elements from a list in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The list key' },
        start: { type: 'number', description: 'Start index' },
        stop: { type: 'number', description: 'Stop index' },
      },
      required: ['key', 'start', 'stop'],
    },
  },

  // Set Operations
  {
    name: 'redis_sadd',
    description: 'Add one or more members to a set in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The set key' },
        members: { type: 'array', items: { type: 'string' }, description: 'Members to add' },
      },
      required: ['key', 'members'],
    },
  },
  {
    name: 'redis_srem',
    description: 'Remove one or more members from a set in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The set key' },
        members: { type: 'array', items: { type: 'string' }, description: 'Members to remove' },
      },
      required: ['key', 'members'],
    },
  },
  {
    name: 'redis_smembers',
    description: 'Get all members of a set in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The set key' },
      },
      required: ['key'],
    },
  },
  {
    name: 'redis_sismember',
    description: 'Check if a member is a member of a set in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The set key' },
        member: { type: 'string', description: 'The member to check' },
      },
      required: ['key', 'member'],
    },
  },

  // Sorted Set Operations
  {
    name: 'redis_zadd',
    description: 'Add one or more members to a sorted set in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The sorted set key' },
        members: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              score: { type: 'number' },
              value: { type: 'string' },
            },
            required: ['score', 'value'],
          },
          description: 'Members to add with their scores',
        },
      },
      required: ['key', 'members'],
    },
  },
  {
    name: 'redis_zrange',
    description: 'Get a range of members from a sorted set in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The sorted set key' },
        min: { type: 'number', description: 'Start index or score' },
        max: { type: 'number', description: 'Stop index or score' },
        options: {
          type: 'object',
          description: 'Optional ZRANGE options (e.g., BY, REV, WITHSCORES, LIMIT)',
        },
      },
      required: ['key', 'min', 'max'],
    },
  },
  {
    name: 'redis_zrem',
    description: 'Remove one or more members from a sorted set in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The sorted set key' },
        members: { type: 'array', items: { type: 'string' }, description: 'Members to remove' },
      },
      required: ['key', 'members'],
    },
  },

  // General Operations
  {
    name: 'redis_keys',
    description: 'Find all keys matching the given pattern in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        pattern: { type: 'string', description: 'The key pattern' },
      },
      required: ['pattern'],
    },
  },
  {
    name: 'redis_expire',
    description: 'Set a key\'s time to live in seconds in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The key to set TTL for' },
        seconds: { type: 'number', description: 'Time to live in seconds' },
      },
      required: ['key', 'seconds'],
    },
  },
  {
    name: 'redis_ttl',
    description: 'Get the time to live for a key in Redis',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The key to check TTL for' },
      },
      required: ['key'],
    },
  },
  {
    name: 'redis_flushdb',
    description: 'Delete all keys of the currently selected Redis database',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'redis_flushall',
    description: 'Delete all keys of all Redis databases',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },

  // ==================== Pub/Sub Operations ====================
  {
    name: 'redis_publish',
    description:
      'Publish a message to a Redis Pub/Sub channel and return the number of subscribers that received it',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        channel: { type: 'string', description: 'The channel to publish to' },
        message: { type: 'string', description: 'The message payload to publish' },
      },
      required: ['channel', 'message'],
    },
  },
  {
    name: 'redis_subscribe_test',
    description:
      'Subscribe to a Redis Pub/Sub channel for a fixed time window and return the messages received during that window (uses a dedicated subscriber connection)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        channel: { type: 'string', description: 'The channel to subscribe to' },
        timeoutMs: {
          type: 'number',
          description: 'Listening window in milliseconds (default: 3000)',
        },
      },
      required: ['channel'],
    },
  },

  // ==================== Server & Info Operations ====================
  {
    name: 'redis_info',
    description: 'Get information and statistics about the Redis server',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        section: {
          type: 'string',
          description:
            'Optional section to get (server, clients, memory, persistence, stats, replication, cpu, cluster, keyspace, all, default)',
        },
      },
    },
  },
  {
    name: 'redis_dbsize',
    description: 'Get the number of keys in the currently selected Redis database',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
      },
    },
  },
  {
    name: 'redis_type',
    description: 'Get the data type of a key in Redis (string, list, set, zset, hash, stream)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        key: { type: 'string', description: 'The key to check type for' },
      },
      required: ['key'],
    },
  },
  {
    name: 'redis_scan',
    description:
      'Incrementally iterate over Redis keys using cursor-based pagination (safer than KEYS for large datasets)',
    inputSchema: {
      type: 'object',
      properties: {
        ...aliasProperty,
        cursor: { type: 'string', description: 'Cursor position (use \'0\' to start)' },
        match: { type: 'string', description: 'Optional glob-style pattern to filter keys' },
        count: {
          type: 'number',
          description: 'Optional hint for number of keys to return per call (default: 10)',
        },
      },
      required: ['cursor'],
    },
  },

  // ==================== Connection Management ====================
  {
    name: 'redis_list_connections',
    description: 'List all configured Redis connections with their status (connected/disconnected)',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
];

/**
 * Register Redis tools with the tool registry.
 * This makes all Redis operations available through the MCP server.
 */
registerTools(DatabaseType.Redis, redisToolDefinitions);
