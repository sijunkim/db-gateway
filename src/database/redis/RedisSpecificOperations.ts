/**
 * A single message captured during a Pub/Sub subscribe test.
 */
export interface RedisPubSubMessage {
  /** The channel the message was received on */
  channel: string;
  /** The message payload */
  message: string;
}

/**
 * Result of a Pub/Sub subscribe test that listens on a channel for a fixed window.
 */
export interface RedisSubscribeTestResult {
  /** The channel that was subscribed to */
  channel: string;
  /** The listening window in milliseconds */
  timeoutMs: number;
  /** The number of messages received during the window */
  messageCount: number;
  /** The messages received during the window, in arrival order */
  received: RedisPubSubMessage[];
}

/**
 * Defines the interface for Redis-specific database operations.
 *
 * This interface provides a comprehensive set of Redis operations including
 * string, hash, list, set, sorted set operations, Pub/Sub, as well as server
 * management and connection handling capabilities.
 */
export interface RedisSpecificOperations {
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
  get(key: string, alias?: string): Promise<string | null>;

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
  set(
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
  ): Promise<string | null>;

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
  del(keys: string | string[], alias?: string): Promise<number>;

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
  incr(key: string, alias?: string): Promise<number>;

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
  decr(key: string, alias?: string): Promise<number>;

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
  hGet(key: string, field: string, alias?: string): Promise<string | null>;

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
  hSet(key: string, field: string, value: string, alias?: string): Promise<number>;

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
  hGetAll(key: string, alias?: string): Promise<Record<string, string>>;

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
  hDel(key: string, fields: string | string[], alias?: string): Promise<number>;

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
  lPush(key: string, elements: string | string[], alias?: string): Promise<number>;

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
  rPush(key: string, elements: string | string[], alias?: string): Promise<number>;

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
  lPop(key: string, alias?: string): Promise<string | null>;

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
  rPop(key: string, alias?: string): Promise<string | null>;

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
  lRange(key: string, start: number, stop: number, alias?: string): Promise<string[]>;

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
  sAdd(key: string, members: string | string[], alias?: string): Promise<number>;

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
  sRem(key: string, members: string | string[], alias?: string): Promise<number>;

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
  sMembers(key: string, alias?: string): Promise<string[]>;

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
  sIsMember(key: string, member: string, alias?: string): Promise<number>;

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
  zAdd(
    key: string,
    members: { score: number; value: string }[],
    alias?: string
  ): Promise<number>;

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
  zRange(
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
  ): Promise<string[]>;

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
  zRem(key: string, members: string | string[], alias?: string): Promise<number>;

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
  keys(pattern: string, alias?: string): Promise<string[]>;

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
  expire(key: string, seconds: number, alias?: string): Promise<number>;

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
  ttl(key: string, alias?: string): Promise<number>;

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
  flushDb(alias?: string): Promise<string>;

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
  flushAll(alias?: string): Promise<string>;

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
  publish(channel: string, message: string, alias?: string): Promise<number>;

  /**
   * Subscribe to a channel for a fixed time window and capture received messages.
   *
   * Opens a dedicated subscriber connection, listens on the channel for the given
   * window, then unsubscribes and closes the subscriber. Useful for verifying that
   * Pub/Sub delivery works end-to-end (combined with publish from another caller).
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
  subscribeTest(channel: string, timeoutMs?: number, alias?: string): Promise<RedisSubscribeTestResult>;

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
  info(section?: string, alias?: string): Promise<string>;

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
  dbSize(alias?: string): Promise<number>;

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
  type(key: string, alias?: string): Promise<string>;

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
  scan(
    cursor: string,
    options?: { MATCH?: string; COUNT?: number },
    alias?: string
  ): Promise<{ cursor: string; keys: string[] }>;

  // ==================== Connection Management ====================

  /**
   * List all configured Redis connections with their status and metadata.
   *
   * @returns An array of connection information objects containing alias, host, port,
   *          database, connection status, and server information
   *
   * @example
   * ```typescript
   * const connections = await redis.listConnections();
   * console.log(connections[0].status); // 'connected'
   * ```
   */
  listConnections(): Promise<unknown>;

  // ==================== Multi-Connection Support ====================

  /**
   * Get all configured connection aliases.
   *
   * @returns An array of connection alias strings
   *
   * @example
   * ```typescript
   * const aliases = redis.getAliases();
   * ```
   */
  getAliases?(): string[];

  /**
   * Get the default connection alias.
   *
   * @returns The default alias string, or null if no default is configured
   *
   * @example
   * ```typescript
   * const defaultAlias = redis.getDefaultAlias();
   * ```
   */
  getDefaultAlias?(): string | null;
}
