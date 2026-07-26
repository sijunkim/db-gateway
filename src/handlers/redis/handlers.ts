import { RedisSpecificOperations } from '../../database/redis/RedisSpecificOperations';
import { hasProperty, hasStringProperty } from '../../utils/typeGuards';
import { getAlias, ToolArguments, ToolHandlerMap } from '../types';

/**
 * Creates a map of Redis tool handlers that handle various Redis operations.
 *
 * This factory function generates handlers for Redis-specific operations including:
 * - String operations (GET, SET, DEL, INCR, DECR)
 * - Hash operations (HGET, HSET, HGETALL, HDEL)
 * - List operations (LPUSH, RPUSH, LPOP, RPOP, LRANGE)
 * - Set operations (SADD, SREM, SMEMBERS, SISMEMBER)
 * - Sorted set operations (ZADD, ZRANGE, ZREM)
 * - General operations (KEYS, EXPIRE, TTL, FLUSHDB, FLUSHALL)
 * - Server and info operations (INFO, DBSIZE, TYPE, SCAN)
 * - Connection management
 *
 * @param operations - The RedisSpecificOperations instance that provides Redis functionality
 * @returns A map of tool names to their corresponding handler functions
 *
 * @example
 * ```typescript
 * const operations = new RedisSpecificOperations(redisClient);
 * const handlers = createRedisToolHandlers(operations);
 *
 * // Execute a handler
 * const result = await handlers.redis_get({
 *   key: 'user:123',
 *   alias: 'cache'
 * });
 * ```
 */
export function createRedisToolHandlers(operations: RedisSpecificOperations): ToolHandlerMap {
  return {
    // String Operations
    redis_get: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      return operations.get(args.key, getAlias(args));
    },

    redis_set: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasStringProperty(args, 'value')) {
        throw new Error('Argument \'value\' must be a string.');
      }
      return operations.set(
        args.key,
        args.value,
        hasProperty(args, 'options') ? (args.options as { EX?: number; PX?: number; KEEPTTL?: boolean; GET?: boolean; XX?: boolean; NX?: boolean }) : undefined,
        getAlias(args),
      );
    },

    redis_del: (args: ToolArguments) => {
      if (!hasProperty(args, 'keys')) {
        throw new Error('Argument \'keys\' is required.');
      }
      return operations.del(args.keys as string | string[], getAlias(args));
    },

    redis_incr: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      return operations.incr(args.key, getAlias(args));
    },

    redis_decr: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      return operations.decr(args.key, getAlias(args));
    },

    // Hash Operations
    redis_hget: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasStringProperty(args, 'field')) {
        throw new Error('Argument \'field\' must be a string.');
      }
      return operations.hGet(args.key, args.field, getAlias(args));
    },

    redis_hset: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasStringProperty(args, 'field')) {
        throw new Error('Argument \'field\' must be a string.');
      }
      if (!hasStringProperty(args, 'value')) {
        throw new Error('Argument \'value\' must be a string.');
      }
      return operations.hSet(args.key, args.field, args.value, getAlias(args));
    },

    redis_hgetall: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      return operations.hGetAll(args.key, getAlias(args));
    },

    redis_hdel: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasProperty(args, 'fields')) {
        throw new Error('Argument \'fields\' is required.');
      }
      return operations.hDel(args.key, args.fields as string | string[], getAlias(args));
    },

    // List Operations
    redis_lpush: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasProperty(args, 'elements')) {
        throw new Error('Argument \'elements\' is required.');
      }
      return operations.lPush(args.key, args.elements as string | string[], getAlias(args));
    },

    redis_rpush: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasProperty(args, 'elements')) {
        throw new Error('Argument \'elements\' is required.');
      }
      return operations.rPush(args.key, args.elements as string | string[], getAlias(args));
    },

    redis_lpop: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      return operations.lPop(args.key, getAlias(args));
    },

    redis_rpop: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      return operations.rPop(args.key, getAlias(args));
    },

    redis_lrange: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasProperty(args, 'start') || typeof args.start !== 'number') {
        throw new Error('Argument \'start\' must be a number.');
      }
      if (!hasProperty(args, 'stop') || typeof args.stop !== 'number') {
        throw new Error('Argument \'stop\' must be a number.');
      }
      return operations.lRange(args.key, args.start, args.stop, getAlias(args));
    },

    // Set Operations
    redis_sadd: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasProperty(args, 'members')) {
        throw new Error('Argument \'members\' is required.');
      }
      return operations.sAdd(args.key, args.members as string | string[], getAlias(args));
    },

    redis_srem: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasProperty(args, 'members')) {
        throw new Error('Argument \'members\' is required.');
      }
      return operations.sRem(args.key, args.members as string | string[], getAlias(args));
    },

    redis_smembers: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      return operations.sMembers(args.key, getAlias(args));
    },

    redis_sismember: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasStringProperty(args, 'member')) {
        throw new Error('Argument \'member\' must be a string.');
      }
      return operations.sIsMember(args.key, args.member, getAlias(args));
    },

    // Sorted Set Operations
    redis_zadd: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasProperty(args, 'members')) {
        throw new Error('Argument \'members\' is required.');
      }
      return operations.zAdd(args.key, args.members as { score: number; value: string }[], getAlias(args));
    },

    redis_zrange: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasProperty(args, 'min')) {
        throw new Error('Argument \'min\' is required.');
      }
      if (!hasProperty(args, 'max')) {
        throw new Error('Argument \'max\' is required.');
      }
      return operations.zRange(
        args.key,
        args.min as string | number,
        args.max as string | number,
        hasProperty(args, 'options') ? (args.options as Record<string, unknown>) : undefined,
        getAlias(args),
      );
    },

    redis_zrem: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasProperty(args, 'members')) {
        throw new Error('Argument \'members\' is required.');
      }
      return operations.zRem(args.key, args.members as string | string[], getAlias(args));
    },

    // General Operations
    redis_keys: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'pattern')) {
        throw new Error('Argument \'pattern\' must be a string.');
      }
      return operations.keys(args.pattern, getAlias(args));
    },

    redis_expire: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      if (!hasProperty(args, 'seconds') || typeof args.seconds !== 'number') {
        throw new Error('Argument \'seconds\' must be a number.');
      }
      return operations.expire(args.key, args.seconds, getAlias(args));
    },

    redis_ttl: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      return operations.ttl(args.key, getAlias(args));
    },

    redis_flushdb: (args: ToolArguments) => operations.flushDb(getAlias(args)),

    redis_flushall: (args: ToolArguments) => operations.flushAll(getAlias(args)),

    // Pub/Sub Operations
    redis_publish: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'channel')) {
        throw new Error('Argument \'channel\' must be a string.');
      }
      if (!hasStringProperty(args, 'message')) {
        throw new Error('Argument \'message\' must be a string.');
      }
      return operations.publish(args.channel, args.message, getAlias(args));
    },

    redis_subscribe_test: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'channel')) {
        throw new Error('Argument \'channel\' must be a string.');
      }
      const timeoutMs =
        hasProperty(args, 'timeoutMs') && typeof args.timeoutMs === 'number'
          ? args.timeoutMs
          : undefined;
      return operations.subscribeTest(args.channel, timeoutMs, getAlias(args));
    },

    // Server & Info Operations
    redis_info: (args: ToolArguments) => {
      const section = hasStringProperty(args, 'section') ? args.section : undefined;
      return operations.info(section, getAlias(args));
    },

    redis_dbsize: (args: ToolArguments) => operations.dbSize(getAlias(args)),

    redis_type: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'key')) {
        throw new Error('Argument \'key\' must be a string.');
      }
      return operations.type(args.key, getAlias(args));
    },

    redis_scan: (args: ToolArguments) => {
      if (!hasStringProperty(args, 'cursor')) {
        throw new Error('Argument \'cursor\' must be a string.');
      }
      const options: { MATCH?: string; COUNT?: number } = {};
      if (hasStringProperty(args, 'match')) {
        options.MATCH = args.match;
      }
      if (hasProperty(args, 'count') && typeof args.count === 'number') {
        options.COUNT = args.count;
      }
      return operations.scan(
        args.cursor,
        Object.keys(options).length > 0 ? options : undefined,
        getAlias(args),
      );
    },

    // Connection Management
    redis_list_connections: () => {
      return operations.listConnections();
    },
  };
}
