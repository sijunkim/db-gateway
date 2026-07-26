/**
 * Connection information for a Kafka instance.
 *
 * This interface provides metadata about a configured Kafka connection,
 * including broker addresses and connection status.
 *
 * @interface KafkaConnectionInfo
 *
 * @example
 * ```typescript
 * const connections = await kafka.listConnections();
 * connections.forEach(conn => {
 *   console.log(`${conn.alias}: ${conn.isConnected ? 'connected' : 'disconnected'}`);
 *   console.log(`  Brokers: ${conn.brokers.join(', ')}`);
 * });
 * ```
 */
export interface KafkaConnectionInfo {
  /** Unique identifier for this connection */
  alias: string;
  /** List of broker addresses (e.g., ['broker1:9092', 'broker2:9092']) */
  brokers: string[];
  /** Client identifier used for Kafka connections */
  clientId: string;
  /** Whether this is the default connection when alias is not specified */
  isDefault: boolean;
  /** Whether the connection is currently active */
  isConnected: boolean;
}

/**
 * Metadata for a Kafka topic including partition information.
 */
export interface TopicMetadata {
  /** Topic name */
  name: string;
  /** Array of partition metadata */
  partitions: Array<{
    /** Partition ID number */
    partitionId: number;
    /** Broker ID of the partition leader */
    leader: number;
    /** Array of broker IDs that have replicas of this partition */
    replicas: number[];
    /** In-sync replica set - broker IDs that are up-to-date with the leader */
    isr: number[];
  }>;
}

/**
 * Kafka cluster information including brokers and controller.
 */
export interface ClusterInfo {
  /** Unique cluster identifier */
  clusterId: string;
  /** Broker ID of the current controller, or null if no controller */
  controller: number | null;
  /** Array of broker information */
  brokers: Array<{
    /** Broker ID */
    nodeId: number;
    /** Broker hostname */
    host: string;
    /** Broker port number */
    port: number;
  }>;
}

/**
 * Configuration entry for a Kafka topic.
 */
export interface TopicConfig {
  /** Configuration key name */
  name: string;
  /** Configuration value */
  value: string;
  /** Whether this is a default value or explicitly set */
  isDefault: boolean;
  /** Whether this value is sensitive and should be masked */
  isSensitive: boolean;
}

/**
 * Options for creating a new Kafka topic.
 */
export interface CreateTopicOptions {
  /** Number of partitions for the topic (default: 1) */
  numPartitions?: number;
  /** Replication factor for the topic (default: 1) */
  replicationFactor?: number;
  /** Topic-level configuration entries (e.g., retention.ms, compression.type) */
  configEntries?: Record<string, string>;
}

/**
 * Options for resetting consumer group offsets.
 *
 * Specify one of: offset, timestamp, or resetTo.
 */
export interface ResetOffsetOptions {
  /** Reset to a specific offset value */
  offset?: string;
  /** Reset to the offset at this timestamp (epoch milliseconds) */
  timestamp?: number;
  /** Reset to earliest (beginning) or latest (end) of the topic */
  resetTo?: 'earliest' | 'latest';
  /** Specific partitions to reset (if not provided, resets all partitions) */
  partitions?: number[];
}

/**
 * Description of a consumer group including state and members.
 */
export interface ConsumerGroupDescription {
  /** Consumer group identifier */
  groupId: string;
  /** Current state (e.g., 'Stable', 'Empty', 'PreparingRebalance') */
  state: string;
  /** Partition assignment protocol used by the group */
  protocol: string;
  /** Protocol type (typically 'consumer') */
  protocolType: string;
  /** Array of consumer group members */
  members: Array<{
    /** Unique member ID assigned by the coordinator */
    memberId: string;
    /** Client ID specified by the consumer */
    clientId: string;
    /** Host where the consumer is running */
    clientHost: string;
    /** Binary partition assignment data */
    memberAssignment: Buffer;
  }>;
}

/**
 * Offset information for a partition.
 */
export interface TopicOffset {
  /** Partition number */
  partition: number;
  /** Current offset */
  offset: string;
  /** High watermark - offset of the last message + 1 */
  high: string;
  /** Low watermark - offset of the first available message */
  low: string;
}

/**
 * Kafka message with metadata.
 */
export interface KafkaMessage {
  /** Partition the message was written to */
  partition: number;
  /** Message offset within the partition */
  offset: string;
  /** Message timestamp (epoch milliseconds as string) */
  timestamp: string;
  /** Message key (used for partitioning) or null */
  key: string | null;
  /** Message value (payload) or null */
  value: string | null;
  /** Optional message headers */
  headers?: Record<string, string>;
}

/**
 * Kafka-specific operations interface.
 *
 * This interface defines all operations specific to Apache Kafka, including
 * topic management, consumer group administration, message operations, and
 * cluster monitoring. It follows Kafka's streaming and messaging semantics.
 *
 * @example
 * ```typescript
 * const ops: KafkaSpecificOperations = kafkaInstance.getOperations();
 *
 * // List topics
 * const topics = await ops.listTopics();
 *
 * // Produce a message
 * await ops.produceMessage('events', {
 *   key: 'user-123',
 *   value: JSON.stringify({ action: 'login' })
 * });
 *
 * // Consume latest messages
 * const messages = await ops.getLatestMessages('events', 10);
 * ```
 */
export interface KafkaSpecificOperations {
  // ==================== Connection Management ====================

  /**
   * Lists all configured Kafka connections with their status.
   *
   * @returns A promise resolving to an array of connection information
   *
   * @example
   * ```typescript
   * const connections = await operations.listConnections();
   * connections.forEach(c => console.log(`${c.alias}: ${c.isConnected ? 'connected' : 'disconnected'}`));
   * ```
   */
  listConnections(): Promise<KafkaConnectionInfo[]>;

  /**
   * Returns the list of configured connection aliases.
   *
   * @returns An array of alias strings
   *
   * @example
   * ```typescript
   * const aliases = operations.getAliases(); // ['production', 'staging']
   * ```
   */
  getAliases(): string[];

  // ==================== Topic Operations ====================

  /**
   * Lists all non-internal topics in the Kafka cluster.
   *
   * Internal topics (starting with '__') are automatically filtered out.
   *
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to array of topic names
   */
  listTopics(alias?: string): Promise<string[]>;

  /**
   * Retrieves detailed metadata for a specific topic.
   *
   * Returns partition information including leaders, replicas, and in-sync replicas.
   * Useful for understanding topic configuration and health.
   *
   * @param topicName - Name of the topic to describe
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to topic metadata, or null if topic doesn't exist
   */
  describeTopic(topicName: string, alias?: string): Promise<TopicMetadata | null>;

  /**
   * Retrieves offset information for all partitions of a topic.
   *
   * Returns the low and high watermarks for each partition, indicating the
   * range of available offsets.
   *
   * @param topicName - Name of the topic
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to array of partition offset information
   */
  getTopicOffsets(topicName: string, alias?: string): Promise<TopicOffset[]>;

  /**
   * Creates a new Kafka topic.
   *
   * @param topicName - Unique name for the new topic
   * @param options - Optional topic configuration
   * @param alias - Optional connection alias to use
   * @returns Promise that resolves when topic is created
   * @throws {Error} If topic creation fails or topic already exists
   */
  createTopic(topicName: string, options?: CreateTopicOptions, alias?: string): Promise<void>;

  /**
   * Deletes a Kafka topic.
   *
   * Warning: This operation is irreversible and will delete all messages in the topic.
   * Ensure topic deletion is enabled on the cluster (delete.topic.enable=true).
   *
   * @param topicName - Name of the topic to delete
   * @param alias - Optional connection alias to use
   * @returns Promise that resolves when topic is deleted
   * @throws {Error} If topic deletion fails
   */
  deleteTopic(topicName: string, alias?: string): Promise<void>;

  /**
   * Retrieves all configuration entries for a topic.
   *
   * Returns both default and custom configuration values. Sensitive values
   * may be masked based on broker configuration.
   *
   * @param topicName - Name of the topic
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to array of configuration entries
   */
  getTopicConfig(topicName: string, alias?: string): Promise<TopicConfig[]>;

  /**
   * Updates configuration settings for a topic.
   *
   * Common configurations include:
   * - retention.ms: Message retention time in milliseconds
   * - max.message.bytes: Maximum message size in bytes
   * - compression.type: Compression codec (gzip, snappy, lz4, zstd)
   * - cleanup.policy: delete or compact
   *
   * @param topicName - Name of the topic
   * @param configs - Map of configuration key-value pairs to update
   * @param alias - Optional connection alias to use
   * @returns Promise that resolves when configuration is updated
   * @throws {Error} If configuration update fails
   */
  alterTopicConfig(topicName: string, configs: Record<string, string>, alias?: string): Promise<void>;

  /**
   * Adds more partitions to an existing topic.
   *
   * Note: You can only increase the number of partitions, never decrease.
   * Adding partitions may affect message ordering for key-based partitioning.
   *
   * @param topicName - Name of the topic
   * @param numPartitions - New total number of partitions (must be greater than current)
   * @param alias - Optional connection alias to use
   * @returns Promise that resolves when partitions are added
   * @throws {Error} If partition addition fails
   */
  addPartitions(topicName: string, numPartitions: number, alias?: string): Promise<void>;

  // ==================== Consumer Group Operations ====================

  /**
   * Lists all consumer groups in the Kafka cluster.
   *
   * Returns basic information about each group. Use describeConsumerGroup()
   * for detailed information about a specific group.
   *
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to array of consumer group information
   */
  listConsumerGroups(alias?: string): Promise<Array<{ groupId: string; protocolType: string }>>;

  /**
   * Retrieves detailed information about a consumer group.
   *
   * Returns group state, active members, and partition assignments. Useful for
   * monitoring consumer health and debugging consumption issues.
   *
   * @param groupId - Consumer group identifier
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to consumer group description, or null if group doesn't exist
   */
  describeConsumerGroup(groupId: string, alias?: string): Promise<ConsumerGroupDescription | null>;

  /**
   * Retrieves committed offsets for a consumer group on a specific topic.
   *
   * Shows the current consumption position for each partition. The offset
   * indicates the next message to be consumed.
   *
   * @param groupId - Consumer group identifier
   * @param topicName - Topic name
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to array of partition offsets with metadata
   */
  getConsumerGroupOffsets(groupId: string, topicName: string, alias?: string): Promise<Array<{ partition: number; offset: string; metadata: string | null }>>;

  /**
   * Resets consumer group offsets for a topic to a specified position.
   *
   * Allows replaying messages from a specific point or skipping to latest.
   * The consumer group must be inactive (no running consumers) for this
   * operation to succeed.
   *
   * Use cases:
   * - Replaying messages after fixing a bug
   * - Skipping corrupted or problematic messages
   * - Starting consumption from a specific time
   *
   * @param groupId - Consumer group identifier
   * @param topicName - Topic name
   * @param options - Reset options specifying the target position
   * @param alias - Optional connection alias to use
   * @returns Promise that resolves when offsets are reset
   * @throws {Error} If reset fails or consumer group has active members
   */
  resetConsumerOffsets(groupId: string, topicName: string, options: ResetOffsetOptions, alias?: string): Promise<void>;

  /**
   * Deletes a consumer group.
   *
   * The consumer group must be empty (no active members) for deletion to succeed.
   * Useful for cleaning up inactive or abandoned consumer groups.
   *
   * @param groupId - Consumer group identifier to delete
   * @param alias - Optional connection alias to use
   * @returns Promise that resolves when group is deleted
   * @throws {Error} If deletion fails or group has active members
   */
  deleteConsumerGroup(groupId: string, alias?: string): Promise<void>;

  // ==================== Cluster Operations ====================

  /**
   * Retrieves information about the Kafka cluster.
   *
   * Returns cluster ID, controller broker, and list of all brokers with their
   * connection details. Useful for monitoring cluster health and topology.
   *
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to cluster information
   */
  getClusterInfo(alias?: string): Promise<ClusterInfo>;

  // ==================== Message Operations ====================

  /**
   * Retrieves messages from a specific partition starting at a given offset.
   *
   * Creates a temporary consumer to fetch messages. Best used for debugging
   * or inspecting specific messages. Note: Has a 3-second collection timeout.
   *
   * @param topicName - Topic name
   * @param partition - Partition number
   * @param offset - Starting offset (as string)
   * @param limit - Maximum number of messages to retrieve
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to array of messages
   */
  getMessages(topicName: string, partition: number, offset: string, limit: number, alias?: string): Promise<KafkaMessage[]>;

  /**
   * Retrieves the most recent messages from a topic across all partitions.
   *
   * Automatically calculates starting positions to fetch approximately the
   * latest N messages. Messages are sorted by timestamp in descending order.
   * Note: Has a 3-second collection timeout.
   *
   * @param topicName - Topic name
   * @param limit - Maximum number of messages to retrieve
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to array of messages sorted by timestamp (newest first)
   */
  getLatestMessages(topicName: string, limit: number, alias?: string): Promise<KafkaMessage[]>;

  /**
   * Searches for messages within a timestamp range.
   *
   * Retrieves messages from all partitions that fall within the specified
   * time window. Useful for time-based analysis and debugging.
   * Note: Has a 5-second collection timeout.
   *
   * @param topicName - Topic name
   * @param fromTimestamp - Start timestamp (epoch milliseconds)
   * @param toTimestamp - End timestamp (epoch milliseconds)
   * @param limit - Maximum number of messages to return
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to array of messages within the timestamp range
   */
  searchMessagesByTimestamp(topicName: string, fromTimestamp: number, toTimestamp: number, limit: number, alias?: string): Promise<KafkaMessage[]>;

  /**
   * Searches for messages by message key.
   *
   * Scans the entire topic from beginning looking for messages with keys that
   * match or contain the search string. Supports both exact and substring matching.
   *
   * Warning: This operation scans from the beginning and may be slow for large topics.
   * Note: Has a 10-second collection timeout.
   *
   * @param topicName - Topic name
   * @param key - Key to search for (supports partial matches)
   * @param limit - Maximum number of messages to return
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to array of messages with matching keys
   */
  searchMessagesByKey(topicName: string, key: string, limit: number, alias?: string): Promise<KafkaMessage[]>;

  /**
   * Searches for messages by content (value).
   *
   * Scans the entire topic from beginning looking for messages whose value
   * contains the search text. Case-sensitive substring matching.
   *
   * Warning: This operation scans from the beginning and may be very slow for large topics.
   * Consider using other search methods or external indexing for large-scale searches.
   * Note: Has a 10-second collection timeout.
   *
   * @param topicName - Topic name
   * @param searchText - Text to search for in message values
   * @param limit - Maximum number of messages to return
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to array of messages containing the search text
   */
  searchMessagesByContent(topicName: string, searchText: string, limit: number, alias?: string): Promise<KafkaMessage[]>;

  // ==================== Producer Operations ====================

  /**
   * Produces a message to a Kafka topic.
   *
   * Sends a single message with optional key and headers. The message key
   * determines which partition the message will be written to (consistent hashing).
   * Messages with the same key always go to the same partition, maintaining order.
   *
   * @param topicName - Topic to send the message to
   * @param message - Message object containing key, value, and optional headers
   * @param alias - Optional connection alias to use
   * @returns Promise resolving to partition and offset where message was written
   * @throws {Error} If message production fails
   */
  produceMessage(topicName: string, message: { key?: string; value: string; headers?: Record<string, string> }, alias?: string): Promise<{ partition: number; offset: string }>;
}
