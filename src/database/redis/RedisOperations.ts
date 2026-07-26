import { createClient, RedisClientType } from 'redis';
import { logger } from '../../utils/logger';
import { Database } from '../Database';
import {
  RedisPubSubMessage,
  RedisSpecificOperations,
  RedisSubscribeTestResult,
} from './RedisSpecificOperations';
import { ToolHandlerMap } from '../../handlers/types';
import { createRedisToolHandlers } from '../../handlers/redis/handlers';
import { registerDatabase } from '../DatabaseRegistry';
import { DatabaseType } from '../types';
import { getRedisConnections, RedisConnectionConfig } from '../../config';

/**
 * Redis connection information including server metadata.
 */
interface RedisConnectionInfo {
  alias: string;
  host: string;
  port: number;
  database: number;
  isDefault: boolean;
  status: string;
  server: {
    version?: string;
    mode?: string;
  } | null;
}

/**
 * Implements Redis database operations with support for multiple connections.
 *
 * This class provides a complete implementation of Redis operations including
 * string, hash, list, set, and sorted set operations. It supports multiple
 * Redis connections identified by aliases, automatic reconnection, and idle
 * timeout management.
 *
 * @example
 * ```typescript
 * const redis = new RedisOperations();
 * await redis.connect();
 * await redis.set('key', 'value', { EX: 3600 });
 * const value = await redis.get('key');
 * await redis.disconnect();
 * ```
 */
export class RedisOperations implements Database, RedisSpecificOperations {
  private readonly clients: Map<string, RedisClientType> = new Map();
  private readonly configs: RedisConnectionConfig[] = [];
  private readonly defaultAlias: string | null = null;
  private readonly idleTimers: Map<string, NodeJS.Timeout> = new Map();
  /**
   * Tracks pending connection creation promises to prevent race conditions.
   * When multiple concurrent requests try to create the same connection,
   * all but the first will wait for the pending promise instead of creating duplicates.
   */
  private readonly pendingConnections: Map<string, Promise<RedisClientType>> = new Map();

  /**
   * Creates a new RedisOperations instance and loads connection configurations.
   * Identifies the default connection from the configuration.
   */
  constructor() {
    this.configs = getRedisConnections();
    const defaultConfig = this.configs.find((c) => c.isDefault);
    this.defaultAlias = defaultConfig?.alias || this.configs[0]?.alias || null;
  }

  /**
   * Establishes connections to all configured Redis instances.
   *
   * @throws {Error} If connection to any Redis instance fails
   *
   * @example
   * ```typescript
   * const redis = new RedisOperations();
   * await redis.connect();
   * ```
   */
  async connect(): Promise<void> {
    if (this.configs.length === 0) {
      logger.error('Redis: No connections configured');
      return;
    }

    for (const config of this.configs) {
      try {
        const client = await this.createClient(config);
        this.clients.set(config.alias, client);
        logger.error(`Redis [${config.alias}] connection established (${config.host}:${config.port}/${config.database})`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        logger.error(`Redis [${config.alias}] failed to connect:`, message);
        // Continue with other connections - partial connections allowed
      }
    }
  }

  /**
   * Closes all Redis connections and clears idle timers.
   *
   * @example
   * ```typescript
   * await redis.disconnect();
   * ```
   */
  async disconnect(): Promise<void> {
    // Clear all idle timers
    for (const timer of this.idleTimers.values()) {
      clearTimeout(timer);
    }
    this.idleTimers.clear();

    // Close all clients
    for (const [alias, client] of this.clients.entries()) {
      await client.quit();
      logger.error(`Redis [${alias}] connection closed`);
    }
    this.clients.clear();
  }

  /**
   * Gets the Redis-specific operations interface.
   *
   * @returns This instance as RedisSpecificOperations
   */
  getOperations(): RedisSpecificOperations {
    return this;
  }

  /**
   * Creates tool handlers for MCP integration.
   *
   * @returns Map of tool handlers for Redis operations
   */
  createToolHandlers(): ToolHandlerMap {
    return createRedisToolHandlers(this);
  }

  /**
   * Get all configured connection aliases.
   *
   * @returns An array of connection alias strings
   *
   * @example
   * ```typescript
   * const aliases = redis.getAliases(); // ['main', 'cache', 'session']
   * ```
   */
  getAliases(): string[] {
    return Array.from(this.clients.keys());
  }

  /**
   * Get the default connection alias.
   *
   * @returns The default alias string, or null if no default is configured
   *
   * @example
   * ```typescript
   * const defaultAlias = redis.getDefaultAlias(); // 'main'
   * ```
   */
  getDefaultAlias(): string | null {
    return this.defaultAlias;
  }

  /**
   * Gets a Redis client for the specified alias or the default connection.
   * If the client is not ready, attempts to reconnect automatically.
   * Handles TCP half-open state by disconnecting stale connections before reconnecting.
   * Resets the idle timer for the connection.
   *
   * Uses pendingConnections pattern to prevent race conditions when multiple
   * concurrent requests try to create the same connection.
   *
   * @param alias - Optional connection alias
   * @returns Promise resolving to the Redis client instance
   * @throws {Error} If no connection is configured, alias is unknown, or reconnection fails
   */
  private async getClient(alias?: string): Promise<RedisClientType> {
    const targetAlias = alias || this.defaultAlias;

    if (!targetAlias) {
      throw new Error('No Redis connection configured');
    }

    // Check if there's already a pending connection being created
    const pendingConnection = this.pendingConnections.get(targetAlias);
    if (pendingConnection) {
      // Wait for the existing connection creation to complete
      return pendingConnection;
    }

    let client = this.clients.get(targetAlias);
    if (!client) {
      // Client doesn't exist, try to create it (lazy connection)
      const config = this.configs.find((c) => c.alias === targetAlias);
      if (!config) {
        const available = this.configs.map((c) => c.alias).join(', ') || 'none';
        throw new Error(`Unknown Redis alias: '${targetAlias}'. Available: ${available}`);
      }

      // Create connection promise and register it to prevent race conditions
      logger.error(`Redis [${targetAlias}]: creating new connection...`);
      const connectionPromise = this.createClientWithCleanup(targetAlias, config);
      this.pendingConnections.set(targetAlias, connectionPromise);

      try {
        client = await connectionPromise;
      } finally {
        // Always clean up pending connection entry
        this.pendingConnections.delete(targetAlias);
      }
    }

    // If client is not ready, attempt to reconnect
    if (!client.isReady) {
      logger.error(`Redis [${targetAlias}] client is not ready, attempting to reconnect...`);
      try {
        // Case 1: isOpen but not isReady - TCP half-open state (connection died silently)
        // Must disconnect first to clean up the stale connection
        if (client.isOpen && !client.isReady) {
          logger.error(`Redis [${targetAlias}] detected stale connection (isOpen but not isReady), disconnecting...`);
          try {
            await client.disconnect();
          } catch {
            // Ignore disconnect errors for stale connections
          }
        }

        // Case 2: Client is not open - connect normally
        if (!client.isOpen) {
          await client.connect();
        }

        // Wait for client to become ready with retry
        const maxWaitTime = 5000; // 5 seconds max
        const checkInterval = 100; // Check every 100ms
        let waited = 0;

        while (!client.isReady && waited < maxWaitTime) {
          await new Promise((resolve) => setTimeout(resolve, checkInterval));
          waited += checkInterval;
        }

        if (!client.isReady) {
          throw new Error(`Redis [${targetAlias}] failed to become ready after ${maxWaitTime}ms`);
        }
        logger.error(`Redis [${targetAlias}] reconnected successfully`);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Redis [${targetAlias}] reconnection failed: ${message}`);
      }
    }

    this.resetIdleTimer(targetAlias);
    return client;
  }

  /**
   * Creates a new Redis client and stores it in the clients map.
   * This method encapsulates the connection creation logic for use with pendingConnections.
   *
   * @param alias - The connection alias
   * @param config - Redis connection configuration
   * @returns Promise resolving to the connected Redis client
   * @private
   */
  private async createClientWithCleanup(alias: string, config: RedisConnectionConfig): Promise<RedisClientType> {
    const client = await this.createClient(config);
    this.clients.set(alias, client);
    logger.error(`Redis [${alias}] connection established (${config.host}:${config.port}/${config.database})`);
    return client;
  }

  /**
   * Creates a new Redis client with the given configuration.
   *
   * @param config - Redis connection configuration
   * @returns Promise resolving to the connected Redis client
   * @private
   */
  private async createClient(config: RedisConnectionConfig): Promise<RedisClientType> {
    const redisConfig = {
      username: config.username,
      password: config.password,
      database: config.database,
      socket: {
        host: config.host,
        port: config.port,
        ...(config.tls ? { tls: true as const } : {}),
        connectTimeout: 10000, // fail fast if the handshake stalls (e.g. TLS mismatch) instead of blocking startup
        keepAlive: true, // Enable TCP keep-alive
        keepAliveInitialDelay: 30000, // Send keep-alive probe every 30 seconds
        reconnectStrategy: (retries: number) => {
          if (retries > 10) {
            logger.error(`Redis [${config.alias}] max reconnection attempts reached`);
            return new Error('Max reconnection attempts reached');
          }
          return Math.min(retries * 1000, 30000);
        },
      },
    };

    const client = createClient(redisConfig);
    client.on('error', (err) => logger.error(`Redis [${config.alias}] Client Error:`, err));
    await client.connect();

    return client as RedisClientType;
  }

  /**
   * Resets the idle timeout timer for a connection.
   * When the timeout expires, a warning is logged.
   *
   * @param alias - The connection alias
   */
  private resetIdleTimer(alias: string): void {
    const existingTimer = this.idleTimers.get(alias);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    const config = this.configs.find((c) => c.alias === alias);
    const idleTimeout = config?.idleTimeout || 300000;

    const timer = setTimeout(() => {
      const client = this.clients.get(alias);
      if (client) {
        logger.error(`Redis [${alias}] connection idle timeout, will reconnect on next use`);
      }
    }, idleTimeout);

    this.idleTimers.set(alias, timer);
  }

  // ==================== String Operations ====================

  /**
   * Get the value of a key.
   *
   * @param key - The key to retrieve
   * @param alias - Optional connection alias to use
   * @returns The value stored at the key, or null if the key does not exist
   *
   * @example
   * ```typescript
   * const value = await redis.get('user:123');
   * ```
   */
  async get(key: string, alias?: string): Promise<string | null> {
    const client = await this.getClient(alias);
    return client.get(key);
  }

  /**
   * Set the string value of a key with optional expiration and conditional flags.
   *
   * @param key - The key to set
   * @param value - The value to store
   * @param options - Optional SET command options
   * @param options.EX - Set the specified expire time, in seconds
   * @param options.PX - Set the specified expire time, in milliseconds
   * @param options.KEEPTTL - Retain the time to live associated with the key
   * @param options.GET - Return the old string stored at key, or null if key did not exist
   * @param options.XX - Only set the key if it already exists
   * @param options.NX - Only set the key if it does not already exist
   * @param alias - Optional connection alias to use
   * @returns The old value if GET option is used, otherwise 'OK' or null
   *
   * @example
   * ```typescript
   * await redis.set('user:123', 'John', { EX: 3600 });
   * ```
   */
  async set(
    key: string,
    value: string,
    options?: {
      EX?: number;
      PX?: number;
      KEEPTTL?: boolean;
      GET?: boolean;
      XX?: boolean;
      NX?: boolean;
    },
    alias?: string
  ): Promise<string | null> {
    const client = await this.getClient(alias);
    return client.set(key, value, options);
  }

  /**
   * Delete one or more keys.
   *
   * @param keys - A single key or array of keys to delete
   * @param alias - Optional connection alias to use
   * @returns The number of keys that were deleted
   *
   * @example
   * ```typescript
   * const deleted = await redis.del(['key1', 'key2']);
   * ```
   */
  async del(keys: string | string[], alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.del(keys);
  }

  /**
   * Increment the integer value of a key by one.
   *
   * @param key - The key to increment
   * @param alias - Optional connection alias to use
   * @returns The value of the key after the increment
   *
   * @example
   * ```typescript
   * const newValue = await redis.incr('page:views');
   * ```
   */
  async incr(key: string, alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.incr(key);
  }

  /**
   * Decrement the integer value of a key by one.
   *
   * @param key - The key to decrement
   * @param alias - Optional connection alias to use
   * @returns The value of the key after the decrement
   *
   * @example
   * ```typescript
   * const newValue = await redis.decr('stock:count');
   * ```
   */
  async decr(key: string, alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.decr(key);
  }

  // ==================== Hash Operations ====================

  /**
   * Get the value of a hash field.
   *
   * @param key - The key of the hash
   * @param field - The field in the hash to retrieve
   * @param alias - Optional connection alias to use
   * @returns The value of the field, or null if the field does not exist
   *
   * @example
   * ```typescript
   * const email = await redis.hGet('user:123', 'email');
   * ```
   */
  async hGet(key: string, field: string, alias?: string): Promise<string | null> {
    const client = await this.getClient(alias);
    return client.hGet(key, field);
  }

  /**
   * Set the string value of a hash field.
   *
   * @param key - The key of the hash
   * @param field - The field in the hash to set
   * @param value - The value to store
   * @param alias - Optional connection alias to use
   * @returns 1 if field is a new field, 0 if field already existed
   *
   * @example
   * ```typescript
   * await redis.hSet('user:123', 'email', 'john@example.com');
   * ```
   */
  async hSet(key: string, field: string, value: string, alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.hSet(key, field, value);
  }

  /**
   * Get all fields and values in a hash.
   *
   * @param key - The key of the hash
   * @param alias - Optional connection alias to use
   * @returns An object containing all fields and values of the hash
   *
   * @example
   * ```typescript
   * const user = await redis.hGetAll('user:123');
   * ```
   */
  async hGetAll(key: string, alias?: string): Promise<Record<string, string>> {
    const client = await this.getClient(alias);
    return client.hGetAll(key);
  }

  /**
   * Delete one or more hash fields.
   *
   * @param key - The key of the hash
   * @param fields - A single field or array of fields to delete
   * @param alias - Optional connection alias to use
   * @returns The number of fields that were deleted
   *
   * @example
   * ```typescript
   * const deleted = await redis.hDel('user:123', ['temp', 'cache']);
   * ```
   */
  async hDel(key: string, fields: string | string[], alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.hDel(key, fields);
  }

  // ==================== List Operations ====================

  /**
   * Insert elements at the head of a list.
   *
   * @param key - The key of the list
   * @param elements - A single element or array of elements to push
   * @param alias - Optional connection alias to use
   * @returns The length of the list after the push operation
   *
   * @example
   * ```typescript
   * const length = await redis.lPush('queue', ['task1', 'task2']);
   * ```
   */
  async lPush(key: string, elements: string | string[], alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.lPush(key, elements);
  }

  /**
   * Insert elements at the tail of a list.
   *
   * @param key - The key of the list
   * @param elements - A single element or array of elements to push
   * @param alias - Optional connection alias to use
   * @returns The length of the list after the push operation
   *
   * @example
   * ```typescript
   * const length = await redis.rPush('queue', 'task3');
   * ```
   */
  async rPush(key: string, elements: string | string[], alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.rPush(key, elements);
  }

  /**
   * Remove and return the first element of a list.
   *
   * @param key - The key of the list
   * @param alias - Optional connection alias to use
   * @returns The value of the first element, or null if the list is empty
   *
   * @example
   * ```typescript
   * const task = await redis.lPop('queue');
   * ```
   */
  async lPop(key: string, alias?: string): Promise<string | null> {
    const client = await this.getClient(alias);
    return client.lPop(key);
  }

  /**
   * Remove and return the last element of a list.
   *
   * @param key - The key of the list
   * @param alias - Optional connection alias to use
   * @returns The value of the last element, or null if the list is empty
   *
   * @example
   * ```typescript
   * const task = await redis.rPop('queue');
   * ```
   */
  async rPop(key: string, alias?: string): Promise<string | null> {
    const client = await this.getClient(alias);
    return client.rPop(key);
  }

  /**
   * Get a range of elements from a list.
   *
   * @param key - The key of the list
   * @param start - The starting index (0-based, inclusive)
   * @param stop - The ending index (0-based, inclusive)
   * @param alias - Optional connection alias to use
   * @returns An array of elements in the specified range
   *
   * @example
   * ```typescript
   * const items = await redis.lRange('queue', 0, 9); // Get first 10 items
   * ```
   */
  async lRange(key: string, start: number, stop: number, alias?: string): Promise<string[]> {
    const client = await this.getClient(alias);
    return client.lRange(key, start, stop);
  }

  // ==================== Set Operations ====================

  /**
   * Add one or more members to a set.
   *
   * @param key - The key of the set
   * @param members - A single member or array of members to add
   * @param alias - Optional connection alias to use
   * @returns The number of elements that were added to the set
   *
   * @example
   * ```typescript
   * const added = await redis.sAdd('tags', ['redis', 'database']);
   * ```
   */
  async sAdd(key: string, members: string | string[], alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.sAdd(key, members);
  }

  /**
   * Remove one or more members from a set.
   *
   * @param key - The key of the set
   * @param members - A single member or array of members to remove
   * @param alias - Optional connection alias to use
   * @returns The number of elements that were removed from the set
   *
   * @example
   * ```typescript
   * const removed = await redis.sRem('tags', 'deprecated');
   * ```
   */
  async sRem(key: string, members: string | string[], alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.sRem(key, members);
  }

  /**
   * Get all members of a set.
   *
   * @param key - The key of the set
   * @param alias - Optional connection alias to use
   * @returns An array of all members in the set
   *
   * @example
   * ```typescript
   * const tags = await redis.sMembers('tags');
   * ```
   */
  async sMembers(key: string, alias?: string): Promise<string[]> {
    const client = await this.getClient(alias);
    return client.sMembers(key);
  }

  /**
   * Check if a value is a member of a set.
   *
   * @param key - The key of the set
   * @param member - The member to check
   * @param alias - Optional connection alias to use
   * @returns 1 if the element is a member of the set, 0 otherwise
   *
   * @example
   * ```typescript
   * const exists = await redis.sIsMember('tags', 'redis');
   * ```
   */
  async sIsMember(key: string, member: string, alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.sIsMember(key, member);
  }

  // ==================== Sorted Set Operations ====================

  /**
   * Add one or more members to a sorted set with their scores.
   *
   * @param key - The key of the sorted set
   * @param members - Array of objects containing score and value pairs
   * @param alias - Optional connection alias to use
   * @returns The number of elements added to the sorted set
   *
   * @example
   * ```typescript
   * await redis.zAdd('leaderboard', [
   *   { score: 100, value: 'player1' },
   *   { score: 95, value: 'player2' }
   * ]);
   * ```
   */
  async zAdd(
    key: string,
    members: { score: number; value: string }[],
    alias?: string
  ): Promise<number> {
    const client = await this.getClient(alias);
    return client.zAdd(key, members);
  }

  /**
   * Get a range of members from a sorted set by index or score.
   *
   * @param key - The key of the sorted set
   * @param min - The minimum index or score
   * @param max - The maximum index or score
   * @param options - Optional range query options
   * @param options.BY - Sort by SCORE or LEX (lexicographical)
   * @param options.REV - Reverse the result order
   * @param options.WITHSCORES - Include scores in the result
   * @param options.LIMIT - Limit the number of results with offset and count
   * @param alias - Optional connection alias to use
   * @returns An array of members (and optionally their scores)
   *
   * @example
   * ```typescript
   * const top10 = await redis.zRange('leaderboard', 0, 9, { REV: true });
   * ```
   */
  async zRange(
    key: string,
    min: number | string,
    max: number | string,
    options?: {
      BY?: 'SCORE' | 'LEX';
      REV?: boolean;
      WITHSCORES?: boolean;
      LIMIT?: { offset: number; count: number };
    },
    alias?: string
  ): Promise<string[]> {
    const client = await this.getClient(alias);
    return client.zRange(key, min, max, options);
  }

  /**
   * Remove one or more members from a sorted set.
   *
   * @param key - The key of the sorted set
   * @param members - A single member or array of members to remove
   * @param alias - Optional connection alias to use
   * @returns The number of members removed from the sorted set
   *
   * @example
   * ```typescript
   * const removed = await redis.zRem('leaderboard', 'player1');
   * ```
   */
  async zRem(key: string, members: string | string[], alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.zRem(key, members);
  }

  // ==================== General Operations ====================

  /**
   * Find all keys matching a pattern.
   *
   * @param pattern - The pattern to match (supports glob-style patterns)
   * @param alias - Optional connection alias to use
   * @returns An array of keys matching the pattern
   *
   * @example
   * ```typescript
   * const userKeys = await redis.keys('user:*');
   * ```
   */
  async keys(pattern: string, alias?: string): Promise<string[]> {
    const client = await this.getClient(alias);
    return client.keys(pattern);
  }

  /**
   * Set a key's time to live in seconds.
   *
   * @param key - The key to set expiration on
   * @param seconds - The number of seconds until expiration
   * @param alias - Optional connection alias to use
   * @returns 1 if the timeout was set, 0 if the key does not exist
   *
   * @example
   * ```typescript
   * await redis.expire('session:abc', 3600); // Expire in 1 hour
   * ```
   */
  async expire(key: string, seconds: number, alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.expire(key, seconds);
  }

  /**
   * Get the time to live for a key in seconds.
   *
   * @param key - The key to check
   * @param alias - Optional connection alias to use
   * @returns TTL in seconds, -1 if no expiration, -2 if key does not exist
   *
   * @example
   * ```typescript
   * const ttl = await redis.ttl('session:abc');
   * ```
   */
  async ttl(key: string, alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.ttl(key);
  }

  /**
   * Delete all keys in the current database.
   *
   * @param alias - Optional connection alias to use
   * @returns 'OK' on success
   *
   * @example
   * ```typescript
   * await redis.flushDb();
   * ```
   */
  async flushDb(alias?: string): Promise<string> {
    const client = await this.getClient(alias);
    return client.flushDb();
  }

  /**
   * Delete all keys in all databases.
   *
   * @param alias - Optional connection alias to use
   * @returns 'OK' on success
   *
   * @example
   * ```typescript
   * await redis.flushAll();
   * ```
   */
  async flushAll(alias?: string): Promise<string> {
    const client = await this.getClient(alias);
    return client.flushAll();
  }

  // ==================== Pub/Sub Operations ====================

  /**
   * Publish a message to a channel.
   *
   * @param channel - The channel to publish to
   * @param message - The message payload to publish
   * @param alias - Optional connection alias to use
   * @returns The number of subscribers that received the message
   *
   * @example
   * ```typescript
   * const receivers = await redis.publish('notifications', 'hello');
   * ```
   */
  async publish(channel: string, message: string, alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.publish(channel, message);
  }

  /**
   * Subscribe to a channel for a fixed time window and capture received messages.
   *
   * Uses a dedicated subscriber connection (duplicated from the base client) because a
   * Redis connection in subscriber mode cannot issue regular commands. The subscriber is
   * always unsubscribed and closed when the window ends, even if an error occurs.
   *
   * @param channel - The channel to subscribe to
   * @param timeoutMs - Optional listening window in milliseconds (default 3000)
   * @param alias - Optional connection alias to use
   * @returns The subscribe test result including captured messages
   *
   * @example
   * ```typescript
   * const result = await redis.subscribeTest('notifications', 3000);
   * ```
   */
  async subscribeTest(
    channel: string,
    timeoutMs: number = 3000,
    alias?: string
  ): Promise<RedisSubscribeTestResult> {
    const client = await this.getClient(alias);
    const subscriber = client.duplicate();
    const received: RedisPubSubMessage[] = [];

    await subscriber.connect();
    try {
      await subscriber.subscribe(channel, (message: string, messageChannel: string) => {
        received.push({ channel: messageChannel, message });
      });
      await new Promise((resolve) => setTimeout(resolve, timeoutMs));
    } finally {
      try {
        await subscriber.unsubscribe(channel);
      } catch {
        // Ignore unsubscribe errors during cleanup
      }
      await subscriber.quit();
    }

    return {
      channel,
      timeoutMs,
      messageCount: received.length,
      received,
    };
  }

  // ==================== Server & Info Operations ====================

  /**
   * Get information and statistics about the server.
   *
   * @param section - Optional section name to retrieve specific information
   * @param alias - Optional connection alias to use
   * @returns Server information as a formatted string
   *
   * @example
   * ```typescript
   * const serverInfo = await redis.info('server');
   * ```
   */
  async info(section?: string, alias?: string): Promise<string> {
    const client = await this.getClient(alias);
    return client.info(section);
  }

  /**
   * Get the number of keys in the currently selected database.
   *
   * @param alias - Optional connection alias to use
   * @returns The number of keys in the database
   *
   * @example
   * ```typescript
   * const count = await redis.dbSize();
   * ```
   */
  async dbSize(alias?: string): Promise<number> {
    const client = await this.getClient(alias);
    return client.dbSize();
  }

  /**
   * Get the data type of a key.
   *
   * @param key - The key to check
   * @param alias - Optional connection alias to use
   * @returns The type of the key (string, list, set, zset, hash, or none)
   *
   * @example
   * ```typescript
   * const type = await redis.type('user:123');
   * ```
   */
  async type(key: string, alias?: string): Promise<string> {
    const client = await this.getClient(alias);
    return client.type(key);
  }

  /**
   * Incrementally iterate over keys in the database.
   *
   * @param cursor - The cursor position (use '0' to start a new scan)
   * @param options - Optional scan options
   * @param options.MATCH - Pattern to match keys against
   * @param options.COUNT - Number of elements to return per iteration
   * @param alias - Optional connection alias to use
   * @returns An object containing the next cursor and array of matching keys
   *
   * @example
   * ```typescript
   * const result = await redis.scan('0', { MATCH: 'user:*', COUNT: 100 });
   * ```
   */
  async scan(
    cursor: string,
    options?: { MATCH?: string; COUNT?: number },
    alias?: string
  ): Promise<{ cursor: string; keys: string[] }> {
    const client = await this.getClient(alias);
    const result = await client.scan(cursor, options);
    return { cursor: String(result.cursor), keys: result.keys };
  }

  // ==================== Connection Management ====================

  /**
   * List all configured Redis connections with their status and metadata.
   *
   * Retrieves information about each configured connection including its current
   * status, server version, and operating mode. Uses 5-second timeout for health checks.
   *
   * @returns An array of connection information objects
   *
   * @example
   * ```typescript
   * const connections = await redis.listConnections();
   * connections.forEach(conn => {
   *   console.log(`${conn.alias}: ${conn.status}`);
   * });
   * ```
   */
  async listConnections(): Promise<RedisConnectionInfo[]> {
    const HEALTH_CHECK_TIMEOUT = 5000;
    const connections: RedisConnectionInfo[] = [];

    for (const config of this.configs) {
      const client = this.clients.get(config.alias);
      let status = 'disconnected';
      let serverInfo: { version?: string; mode?: string } | null = null;

      if (client) {
        try {
          if (client.isReady) {
            // Health check with 5-second timeout
            const infoPromise = client.info('server');
            const timeoutPromise = new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Health check timeout')), HEALTH_CHECK_TIMEOUT)
            );

            const info = await Promise.race([infoPromise, timeoutPromise]);
            status = 'connected';
            const lines = info.split('\r\n');
            const version = lines.find((l) => l.startsWith('redis_version:'))?.split(':')[1];
            const mode = lines.find((l) => l.startsWith('redis_mode:'))?.split(':')[1];
            serverInfo = { version, mode };
          } else {
            status = 'not ready';
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (message === 'Health check timeout') {
            status = 'timeout';
          } else {
            status = `error: ${message}`;
          }
        }
      }

      connections.push({
        alias: config.alias,
        host: config.host,
        port: config.port,
        database: config.database,
        isDefault: config.alias === this.defaultAlias,
        status,
        server: serverInfo,
      });
    }

    return connections;
  }
}

// Register Redis database type
registerDatabase(DatabaseType.Redis, RedisOperations);
