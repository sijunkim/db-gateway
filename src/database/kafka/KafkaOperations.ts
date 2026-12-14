import { randomUUID } from 'crypto';
import { Kafka, Admin, Consumer, Producer, type SASLOptions, type KafkaConfig } from 'kafkajs';
import { Database } from '../Database';
import {
  KafkaSpecificOperations,
  KafkaConnectionInfo,
  type TopicMetadata,
  type ConsumerGroupDescription,
  type TopicOffset,
  type KafkaMessage,
  type ClusterInfo,
  type TopicConfig,
  type CreateTopicOptions,
  type ResetOffsetOptions,
} from './KafkaSpecificOperations';
import { ToolHandlerMap } from '../../handlers/types';
import { createKafkaToolHandlers } from '../../handlers/kafka/handlers';
import { registerDatabase } from '../DatabaseRegistry';
import { DatabaseType } from '../types';
import { getKafkaConnections, KafkaConnectionConfig } from '../../config/connectionString';
import { logger } from '../../utils/logger';

/**
 * Internal structure to hold Kafka connection instances for a single alias.
 */
interface KafkaConnection {
  kafka: Kafka;
  admin: Admin;
  producer: Producer | null;
}

/**
 * Kafka operations implementation providing comprehensive message streaming functionality
 * with multi-connection support.
 *
 * This class implements both the Database and KafkaSpecificOperations interfaces,
 * providing full Kafka functionality including topic management, consumer groups,
 * message production/consumption, and cluster administration.
 *
 * Features:
 * - Multi-connection support with alias-based routing
 * - Topic CRUD operations with partition and replication management
 * - Consumer group management and offset control
 * - Message production and consumption
 * - Cluster metadata and monitoring
 * - Automatic connection management with idle timeout
 * - SASL authentication support
 * - SSL/TLS encryption support
 *
 * Environment Configuration:
 * - KAFKA: Connection string(s) in format:
 *   `kafka://user:pass@broker1:9092,broker2:9092?alias=name&mechanism=plain`
 *   Multiple connections can be separated by semicolons.
 *
 * @example
 * ```typescript
 * const kafka = new KafkaOperations();
 *
 * // Create a topic on default connection
 * await kafka.createTopic('orders', { numPartitions: 3, replicationFactor: 1 });
 *
 * // Create a topic on specific connection
 * await kafka.createTopic('events', { numPartitions: 5 }, 'production');
 *
 * // Produce a message
 * await kafka.produceMessage('orders', {
 *   key: 'order-123',
 *   value: JSON.stringify({ orderId: '123', amount: 100 })
 * });
 *
 * // Get latest messages from specific connection
 * const messages = await kafka.getLatestMessages('events', 10, 'staging');
 * ```
 */
export class KafkaOperations implements Database, KafkaSpecificOperations {
  /**
   * Map of Kafka connection instances by alias.
   * @private
   */
  private readonly connections: Map<string, KafkaConnection> = new Map();

  /**
   * Map of pending connection creation promises to prevent race conditions.
   * @private
   */
  private readonly pendingConnections: Map<string, Promise<KafkaConnection>> = new Map();

  /**
   * Array of configured Kafka connections.
   * @private
   */
  private readonly configs: KafkaConnectionConfig[];

  /**
   * The default connection alias.
   * @private
   */
  private readonly defaultAlias: string | null;

  /**
   * Map of idle timers by alias for automatic disconnection.
   * @private
   */
  private readonly idleTimers: Map<string, NodeJS.Timeout> = new Map();

  /**
   * Default idle timeout in milliseconds (5 minutes).
   * @private
   */
  private readonly DEFAULT_IDLE_TIMEOUT = 300000;

  /**
   * Constructs a new KafkaOperations instance.
   *
   * Reads connection configurations from the KAFKA environment variable.
   * The first connection (or the one with `default=true`) becomes the default.
   */
  constructor() {
    this.configs = getKafkaConnections();

    // Determine default alias
    const defaultConfig = this.configs.find((c) => c.isDefault);
    this.defaultAlias = defaultConfig?.alias || this.configs[0]?.alias || null;
  }

  /**
   * Returns the list of configured connection aliases.
   *
   * @returns An array of alias strings
   */
  getAliases(): string[] {
    return this.configs.map((c) => c.alias);
  }

  /**
   * Lists all configured Kafka connections with their status.
   *
   * Performs actual health checks on existing connections to verify they are alive.
   * This ensures accurate connection status reporting even when connections have
   * silently died due to network issues or broker restarts.
   *
   * @returns A promise resolving to an array of connection information
   */
  async listConnections(): Promise<KafkaConnectionInfo[]> {
    const HEALTH_CHECK_TIMEOUT = 5000; // 5 seconds

    const results: KafkaConnectionInfo[] = [];

    for (const config of this.configs) {
      const connection = this.connections.get(config.alias);
      let status: 'connected' | 'disconnected' | string = 'disconnected';

      if (connection) {
        try {
          const healthCheckPromise = connection.admin.describeCluster();

          const timeoutPromise = new Promise<never>((_, reject) => {
            setTimeout(() => reject(new Error('Health check timeout')), HEALTH_CHECK_TIMEOUT);
          });

          await Promise.race([healthCheckPromise, timeoutPromise]);
          status = 'connected';
        } catch (error: unknown) {
          const errorMessage = error instanceof Error ? error.message : String(error);
          status = `error: ${errorMessage}`;
        }
      }

      results.push({
        alias: config.alias,
        brokers: config.brokers,
        clientId: config.clientId || 'db-gateway',
        isDefault: config.alias === this.defaultAlias,
        isConnected: status === 'connected',
      });
    }

    return results;
  }

  /**
   * Builds Kafka client configuration from a connection config.
   *
   * @param config - The connection configuration
   * @returns Kafka client configuration object
   * @private
   */
  private buildKafkaConfig(config: KafkaConnectionConfig): KafkaConfig {
    const kafkaConfig: KafkaConfig = {
      clientId: config.clientId || 'db-gateway',
      brokers: config.brokers,
    };

    // SASL configuration
    if (config.sasl) {
      kafkaConfig.sasl = {
        mechanism: config.sasl.mechanism,
        username: config.sasl.username,
        password: config.sasl.password,
      } as SASLOptions;

      // SSL is typically required with SASL
      if (config.ssl !== false) {
        kafkaConfig.ssl = true;
      }
    } else if (config.ssl) {
      kafkaConfig.ssl = true;
    }

    return kafkaConfig;
  }

  /**
   * Establishes a connection to the Kafka cluster for a specific alias.
   *
   * Creates a Kafka client and admin connection, then validates connectivity
   * by attempting basic cluster operations.
   *
   * @param alias - Optional connection alias (uses default if not specified)
   * @throws {Error} When connection to Kafka cluster fails
   */
  async connect(alias?: string): Promise<void> {
    const targetAlias = alias || this.defaultAlias;
    if (!targetAlias) {
      throw new Error('No Kafka connection configured.');
    }

    // Already connected
    if (this.connections.has(targetAlias)) {
      return;
    }

    const config = this.configs.find((c) => c.alias === targetAlias);
    if (!config) {
      throw new Error(`Unknown Kafka alias: '${targetAlias}'. Available: [${this.getAliases().join(', ')}]`);
    }

    try {
      const kafkaConfig = this.buildKafkaConfig(config);
      const kafka = new Kafka(kafkaConfig);
      const admin = kafka.admin();

      // Register event handlers for Admin to handle disconnection gracefully
      admin.on(admin.events.DISCONNECT, () => {
        logger.error(`Kafka Admin [${targetAlias}] disconnected, will reconnect on next use`);
        this.connections.delete(targetAlias);
      });

      await admin.connect();
      logger.error(`Kafka Admin [${targetAlias}] connection established successfully`);

      this.connections.set(targetAlias, { kafka, admin, producer: null });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to connect to Kafka [${targetAlias}]:`, errorMessage);
      // Continue - partial connections allowed
    }
  }

  /**
   * Disconnects from Kafka and cleans up all resources for a specific alias.
   *
   * Closes producer and admin connections, clears idle timer, and resets state.
   * Safe to call multiple times or when not connected.
   *
   * @param alias - Optional connection alias (disconnects all if not specified)
   */
  async disconnect(alias?: string): Promise<void> {
    if (alias) {
      await this.disconnectAlias(alias);
    } else {
      // Disconnect all connections
      const aliases = Array.from(this.connections.keys());
      for (const a of aliases) {
        await this.disconnectAlias(a);
      }
    }
  }

  /**
   * Disconnects a specific alias connection.
   *
   * @param alias - The connection alias to disconnect
   * @private
   */
  private async disconnectAlias(alias: string): Promise<void> {
    this.clearIdleTimer(alias);

    const connection = this.connections.get(alias);
    if (connection) {
      if (connection.producer) {
        await connection.producer.disconnect();
      }
      await connection.admin.disconnect();
      this.connections.delete(alias);
      logger.error(`Disconnected from Kafka [${alias}].`);
    }
  }

  /**
   * Clears the idle timeout timer for a specific alias.
   *
   * @param alias - The connection alias
   * @private
   */
  private clearIdleTimer(alias: string): void {
    const timer = this.idleTimers.get(alias);
    if (timer) {
      clearTimeout(timer);
      this.idleTimers.delete(alias);
    }
  }

  /**
   * Resets the idle timeout timer for a specific alias.
   *
   * After the configured timeout period, the connection will be
   * automatically closed to conserve resources.
   *
   * @param alias - The connection alias
   * @private
   */
  private resetIdleTimer(alias: string): void {
    this.clearIdleTimer(alias);

    const config = this.configs.find((c) => c.alias === alias);
    const timeout = config?.idleTimeout || this.DEFAULT_IDLE_TIMEOUT;

    const timer = setTimeout(async () => {
      logger.error(`Kafka [${alias}] connection released due to idle timeout`);
      await this.disconnectAlias(alias);
    }, timeout);

    this.idleTimers.set(alias, timer);
  }

  /**
   * Performs a health check on the Kafka connection with timeout.
   *
   * Uses describeCluster() as a lightweight operation to verify the connection
   * is still alive and responsive. This is important for detecting silent
   * connection failures (e.g., NAT/firewall timeout, network issues).
   *
   * @param admin - The Kafka admin client to check
   * @param alias - The connection alias (for logging)
   * @returns True if connection is healthy, false otherwise
   * @private
   */
  private async checkConnectionHealth(admin: Admin, alias: string): Promise<boolean> {
    const HEALTH_CHECK_TIMEOUT = 5000; // 5 seconds

    try {
      const healthCheckPromise = admin.describeCluster();

      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Health check timeout')), HEALTH_CHECK_TIMEOUT);
      });

      await Promise.race([healthCheckPromise, timeoutPromise]);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Kafka [${alias}] health check failed:`, message);
      return false;
    }
  }

  /**
   * Ensures the admin client is connected for a specific alias, reconnecting if necessary.
   *
   * Called before every admin operation to guarantee a valid connection.
   * Performs a health check on existing connections to detect silent failures.
   * Uses pendingConnections to prevent race conditions when multiple requests
   * try to create/recreate connections simultaneously.
   * Also resets the idle timer to prevent premature disconnection.
   *
   * @param alias - Optional connection alias (uses default if not specified)
   * @returns The connected Kafka admin client
   * @throws {Error} If connection cannot be established
   * @private
   */
  private async ensureConnected(alias?: string): Promise<{ admin: Admin; kafka: Kafka; alias: string }> {
    const targetAlias = alias || this.defaultAlias;
    if (!targetAlias) {
      throw new Error('No Kafka connection configured.');
    }

    // 1. Check existing healthy connection
    const existingConnection = this.connections.get(targetAlias);
    if (existingConnection) {
      const isHealthy = await this.checkConnectionHealth(existingConnection.admin, targetAlias);
      if (isHealthy) {
        this.resetIdleTimer(targetAlias);
        return { admin: existingConnection.admin, kafka: existingConnection.kafka, alias: targetAlias };
      }
      // Connection is unhealthy, will recreate below
      logger.error(`Kafka [${targetAlias}] connection is unhealthy, reconnecting...`);
    }

    // 2. Check if connection creation is already in progress (race condition prevention)
    const pendingConnection = this.pendingConnections.get(targetAlias);
    if (pendingConnection) {
      const connection = await pendingConnection;
      return { admin: connection.admin, kafka: connection.kafka, alias: targetAlias };
    }

    // 3. Create new connection with Promise lock
    const connectionPromise = this.recreateConnection(targetAlias, existingConnection);
    this.pendingConnections.set(targetAlias, connectionPromise);

    try {
      const connection = await connectionPromise;
      this.resetIdleTimer(targetAlias);
      return { admin: connection.admin, kafka: connection.kafka, alias: targetAlias };
    } finally {
      this.pendingConnections.delete(targetAlias);
    }
  }

  /**
   * Recreates a Kafka connection, disconnecting the old one if it exists.
   *
   * @param alias - Connection alias
   * @param oldConnection - Optional old connection to disconnect
   * @returns Promise resolving to a new KafkaConnection
   * @private
   */
  private async recreateConnection(alias: string, oldConnection?: KafkaConnection): Promise<KafkaConnection> {
    // Disconnect old connection if it exists
    if (oldConnection) {
      await this.disconnectAlias(alias);
    }

    const config = this.configs.find((c) => c.alias === alias);
    if (!config) {
      throw new Error(`Unknown Kafka alias: '${alias}'. Available: [${this.getAliases().join(', ')}]`);
    }

    logger.error(`Kafka [${alias}]: creating new connection...`);
    const kafkaConfig = this.buildKafkaConfig(config);
    const kafka = new Kafka(kafkaConfig);
    const admin = kafka.admin();

    // Register event handlers for Admin to handle disconnection gracefully
    admin.on(admin.events.DISCONNECT, () => {
      logger.error(`Kafka Admin [${alias}] disconnected, will reconnect on next use`);
      this.connections.delete(alias);
    });

    await admin.connect();
    logger.error(`Kafka Admin [${alias}] connection established successfully`);

    const connection: KafkaConnection = { kafka, admin, producer: null };
    this.connections.set(alias, connection);

    return connection;
  }

  /**
   * Ensures the producer is connected and ready for a specific alias.
   *
   * Creates a producer instance if needed and connects it. Reuses existing
   * producer for efficiency.
   *
   * @param alias - Optional connection alias (uses default if not specified)
   * @returns The connected Kafka producer
   * @throws {Error} If producer connection fails
   * @private
   */
  private async ensureProducer(alias?: string): Promise<Producer> {
    const { kafka, alias: targetAlias } = await this.ensureConnected(alias);
    const connection = this.connections.get(targetAlias)!;

    if (!connection.producer) {
      const producer = kafka.producer();

      // Register event handlers for Producer to handle disconnection gracefully
      producer.on(producer.events.DISCONNECT, () => {
        logger.error(`Kafka Producer [${targetAlias}] disconnected, will reconnect on next use`);
        const conn = this.connections.get(targetAlias);
        if (conn) {
          conn.producer = null;
        }
      });

      await producer.connect();
      logger.error(`Kafka Producer [${targetAlias}] connection established`);
      connection.producer = producer;
    }

    return connection.producer;
  }

  /**
   * Creates a temporary consumer for one-time operations.
   *
   * Used for message retrieval operations that don't need persistent consumer groups.
   * The caller is responsible for disconnecting the returned consumer.
   *
   * @param alias - Optional connection alias (uses default if not specified)
   * @param groupId - Optional consumer group ID (defaults to temporary unique ID)
   * @returns Connected consumer instance
   * @private
   */
  private async createTemporaryConsumer(alias?: string, groupId?: string): Promise<Consumer> {
    const { kafka } = await this.ensureConnected(alias);
    const consumer = kafka.consumer({
      // A timestamp alone collides when two reads start in the same millisecond, and
      // the two consumers then split the partitions and each miss messages.
      groupId: groupId || `db-gateway-temp-${randomUUID()}`,
      // kafkajs defaults this to true for consumers. Reading a misspelled topic would
      // then create it on brokers with auto.create.topics.enable — a write from a read
      // tool, including in read-only mode.
      allowAutoTopicCreation: false,
    });
    await consumer.connect();
    return consumer;
  }

  /**
   * Gets the Kafka-specific operations instance.
   *
   * @returns This instance implementing KafkaSpecificOperations
   */
  getOperations(): KafkaSpecificOperations {
    return this;
  }

  /**
   * Creates the tool handlers for Kafka operations.
   *
   * @returns Map of tool handlers for MCP integration
   */
  createToolHandlers(): ToolHandlerMap {
    return createKafkaToolHandlers(this);
  }

  // ==================== Topic Operations ====================

  /**
   * Lists all topics in the Kafka cluster.
   *
   * Filters out internal topics (those starting with '__').
   *
   * @param alias - Optional connection alias to use
   * @returns Array of topic names
   */
  async listTopics(alias?: string): Promise<string[]> {
    const { admin } = await this.ensureConnected(alias);
    const topics = await admin.listTopics();
    return topics.filter((t) => !t.startsWith('__')); // Exclude internal topics
  }

  /**
   * Retrieves detailed metadata for a specific topic.
   *
   * Returns partition information including leaders, replicas, and in-sync replicas.
   *
   * @param topicName - Name of the topic to describe
   * @param alias - Optional connection alias to use
   * @returns Topic metadata or null if topic doesn't exist
   */
  async describeTopic(topicName: string, alias?: string): Promise<TopicMetadata | null> {
    const { admin } = await this.ensureConnected(alias);
    const metadata = await admin.fetchTopicMetadata({ topics: [topicName] });
    const topic = metadata.topics[0];
    if (!topic) return null;

    return {
      name: topic.name,
      partitions: topic.partitions.map((p) => ({
        partitionId: p.partitionId,
        leader: p.leader,
        replicas: p.replicas,
        isr: p.isr,
      })),
    };
  }

  /**
   * Retrieves offset information for all partitions of a topic.
   *
   * Returns the current offset range (low/high watermarks) for each partition.
   *
   * @param topicName - Name of the topic
   * @param alias - Optional connection alias to use
   * @returns Array of partition offset information
   */
  async getTopicOffsets(topicName: string, alias?: string): Promise<TopicOffset[]> {
    const { admin } = await this.ensureConnected(alias);
    const offsets = await admin.fetchTopicOffsets(topicName);
    return offsets.map((o) => ({
      partition: o.partition,
      offset: o.offset,
      high: o.high,
      low: o.low,
    }));
  }

  /**
   * Creates a new Kafka topic.
   *
   * @param topicName - Unique name for the new topic
   * @param options - Optional topic configuration
   * @param alias - Optional connection alias to use
   * @throws {Error} If topic creation fails or topic already exists
   */
  async createTopic(topicName: string, options?: CreateTopicOptions, alias?: string): Promise<void> {
    const { admin } = await this.ensureConnected(alias);
    await admin.createTopics({
      topics: [
        {
          topic: topicName,
          numPartitions: options?.numPartitions ?? 1,
          replicationFactor: options?.replicationFactor ?? 1,
          configEntries: options?.configEntries
            ? Object.entries(options.configEntries).map(([name, value]) => ({ name, value }))
            : undefined,
        },
      ],
    });
  }

  /**
   * Deletes a Kafka topic.
   *
   * Warning: This operation is irreversible and will delete all messages in the topic.
   *
   * @param topicName - Name of the topic to delete
   * @param alias - Optional connection alias to use
   * @throws {Error} If topic deletion fails
   */
  async deleteTopic(topicName: string, alias?: string): Promise<void> {
    const { admin } = await this.ensureConnected(alias);
    await admin.deleteTopics({ topics: [topicName] });
  }

  /**
   * Retrieves configuration settings for a topic.
   *
   * @param topicName - Name of the topic
   * @param alias - Optional connection alias to use
   * @returns Array of configuration entries
   */
  async getTopicConfig(topicName: string, alias?: string): Promise<TopicConfig[]> {
    const { admin } = await this.ensureConnected(alias);
    const configs = await admin.describeConfigs({
      includeSynonyms: false,
      resources: [{ type: 2, name: topicName }], // 2 = TOPIC
    });
    const topicConfigs = configs.resources[0];
    if (!topicConfigs) return [];

    return topicConfigs.configEntries.map((entry) => ({
      name: entry.configName,
      value: entry.configValue,
      isDefault: entry.isDefault,
      isSensitive: entry.isSensitive,
    }));
  }

  /**
   * Updates configuration settings for a topic.
   *
   * @param topicName - Name of the topic
   * @param configs - Map of configuration key-value pairs to update
   * @param alias - Optional connection alias to use
   * @throws {Error} If configuration update fails
   */
  async alterTopicConfig(topicName: string, configs: Record<string, string>, alias?: string): Promise<void> {
    const { admin } = await this.ensureConnected(alias);
    await admin.alterConfigs({
      validateOnly: false,
      resources: [
        {
          type: 2, // TOPIC
          name: topicName,
          configEntries: Object.entries(configs).map(([name, value]) => ({ name, value })),
        },
      ],
    });
  }

  /**
   * Adds more partitions to an existing topic.
   *
   * Note: You can only increase partitions, not decrease them.
   *
   * @param topicName - Name of the topic
   * @param numPartitions - New total number of partitions
   * @param alias - Optional connection alias to use
   * @throws {Error} If partition addition fails
   */
  async addPartitions(topicName: string, numPartitions: number, alias?: string): Promise<void> {
    const { admin } = await this.ensureConnected(alias);
    await admin.createPartitions({
      topicPartitions: [{ topic: topicName, count: numPartitions }],
    });
  }

  // ==================== Consumer Group Operations ====================

  /**
   * Lists all consumer groups in the Kafka cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns Array of consumer group information
   */
  async listConsumerGroups(alias?: string): Promise<Array<{ groupId: string; protocolType: string }>> {
    const { admin } = await this.ensureConnected(alias);
    const { groups } = await admin.listGroups();
    return groups.map((g) => ({
      groupId: g.groupId,
      protocolType: g.protocolType,
    }));
  }

  /**
   * Retrieves detailed information about a consumer group.
   *
   * @param groupId - Consumer group ID
   * @param alias - Optional connection alias to use
   * @returns Consumer group description or null if group doesn't exist
   */
  async describeConsumerGroup(groupId: string, alias?: string): Promise<ConsumerGroupDescription | null> {
    const { admin } = await this.ensureConnected(alias);
    const descriptions = await admin.describeGroups([groupId]);
    const group = descriptions.groups[0];
    if (!group) return null;

    return {
      groupId: group.groupId,
      state: group.state,
      protocol: group.protocol,
      protocolType: group.protocolType,
      members: group.members.map((m) => ({
        memberId: m.memberId,
        clientId: m.clientId,
        clientHost: m.clientHost,
        memberAssignment: m.memberAssignment,
      })),
    };
  }

  /**
   * Retrieves committed offsets for a consumer group on a specific topic.
   *
   * @param groupId - Consumer group ID
   * @param topicName - Topic name
   * @param alias - Optional connection alias to use
   * @returns Array of partition offsets with metadata
   */
  async getConsumerGroupOffsets(
    groupId: string,
    topicName: string,
    alias?: string
  ): Promise<Array<{ partition: number; offset: string; metadata: string | null }>> {
    const { admin } = await this.ensureConnected(alias);
    const offsets = await admin.fetchOffsets({ groupId, topics: [topicName] });
    const topicOffsets = offsets.find((o) => o.topic === topicName);
    if (!topicOffsets) return [];

    return topicOffsets.partitions.map((p) => ({
      partition: p.partition,
      offset: p.offset,
      metadata: p.metadata,
    }));
  }

  /**
   * Resets consumer group offsets for a topic to a specified position.
   *
   * @param groupId - Consumer group ID
   * @param topicName - Topic name
   * @param options - Reset options specifying the target position
   * @param alias - Optional connection alias to use
   * @throws {Error} If reset fails or consumer group is active
   */
  async resetConsumerOffsets(
    groupId: string,
    topicName: string,
    options: ResetOffsetOptions,
    alias?: string
  ): Promise<void> {
    const { admin } = await this.ensureConnected(alias);

    // Get topic metadata to find all partitions
    const metadata = await admin.fetchTopicMetadata({ topics: [topicName] });
    const allPartitions = metadata.topics[0]?.partitions.map((p) => p.partitionId) || [];
    const targetPartitions = options.partitions || allPartitions;

    let offsetsToSet: Array<{ partition: number; offset: string }> = [];

    if (options.offset !== undefined) {
      // Reset to specific offset
      offsetsToSet = targetPartitions.map((partition) => ({
        partition,
        offset: options.offset!,
      }));
    } else if (options.timestamp !== undefined) {
      // Reset to timestamp
      const offsetsByTimestamp = await admin.fetchTopicOffsetsByTimestamp(
        topicName,
        options.timestamp
      );
      offsetsToSet = offsetsByTimestamp
        .filter((o) => targetPartitions.includes(o.partition) && o.offset !== '-1')
        .map((o) => ({
          partition: o.partition,
          offset: o.offset,
        }));
    } else if (options.resetTo === 'earliest') {
      // Reset to earliest
      const topicOffsets = await admin.fetchTopicOffsets(topicName);
      offsetsToSet = topicOffsets
        .filter((o) => targetPartitions.includes(o.partition))
        .map((o) => ({
          partition: o.partition,
          offset: o.low,
        }));
    } else if (options.resetTo === 'latest') {
      // Reset to latest
      const topicOffsets = await admin.fetchTopicOffsets(topicName);
      offsetsToSet = topicOffsets
        .filter((o) => targetPartitions.includes(o.partition))
        .map((o) => ({
          partition: o.partition,
          offset: o.high,
        }));
    }

    if (offsetsToSet.length > 0) {
      await admin.setOffsets({
        groupId,
        topic: topicName,
        partitions: offsetsToSet,
      });
    }
  }

  /**
   * Deletes a consumer group.
   *
   * The consumer group must be inactive for deletion to succeed.
   *
   * @param groupId - Consumer group ID to delete
   * @param alias - Optional connection alias to use
   * @throws {Error} If deletion fails or group has active members
   */
  async deleteConsumerGroup(groupId: string, alias?: string): Promise<void> {
    const { admin } = await this.ensureConnected(alias);
    await admin.deleteGroups([groupId]);
  }

  // ==================== Cluster Operations ====================

  /**
   * Retrieves information about the Kafka cluster.
   *
   * @param alias - Optional connection alias to use
   * @returns Cluster information including brokers and controller
   */
  async getClusterInfo(alias?: string): Promise<ClusterInfo> {
    const { admin } = await this.ensureConnected(alias);
    const cluster = await admin.describeCluster();

    return {
      clusterId: cluster.clusterId,
      controller: cluster.controller,
      brokers: cluster.brokers.map((b) => ({
        nodeId: b.nodeId,
        host: b.host,
        port: b.port,
      })),
    };
  }

  // ==================== Message Operations ====================

  /**
   * Retrieves messages from a specific partition starting at a given offset.
   *
   * @param topicName - Topic name
   * @param partition - Partition number
   * @param offset - Starting offset
   * @param limit - Maximum number of messages to retrieve
   * @param alias - Optional connection alias to use
   * @returns Array of messages
   */
  async getMessages(
    topicName: string,
    partition: number,
    offset: string,
    limit: number,
    alias?: string
  ): Promise<KafkaMessage[]> {
    const consumer = await this.createTemporaryConsumer(alias);
    const messages: KafkaMessage[] = [];

    try {
      await consumer.subscribe({ topic: topicName, fromBeginning: false });

      let collected = 0;
      const targetOffset = BigInt(offset);

      await consumer.run({
        autoCommit: false,
        eachMessage: async ({ topic, partition: msgPartition, message }) => {
          if (msgPartition === partition && BigInt(message.offset) >= targetOffset) {
            messages.push({
              partition: msgPartition,
              offset: message.offset,
              timestamp: message.timestamp,
              key: message.key?.toString() || null,
              value: message.value?.toString() || null,
              headers: message.headers
                ? Object.fromEntries(
                    Object.entries(message.headers).map(([k, v]) => [
                      k,
                      v?.toString() || '',
                    ])
                  )
                : undefined,
            });
            collected++;
            if (collected >= limit) {
              consumer.pause([{ topic }]);
            }
          }
        },
      });

      // Seek to specific offset
      consumer.seek({ topic: topicName, partition, offset });

      // Wait for messages (with timeout)
      await new Promise((resolve) => setTimeout(resolve, 3000));
    } finally {
      await consumer.disconnect();
    }

    return messages.slice(0, limit);
  }

  /**
   * Retrieves the most recent messages from a topic across all partitions.
   *
   * @param topicName - Topic name
   * @param limit - Maximum number of messages to retrieve
   * @param alias - Optional connection alias to use
   * @returns Array of messages sorted by timestamp (newest first)
   */
  async getLatestMessages(topicName: string, limit: number, alias?: string): Promise<KafkaMessage[]> {
    const { admin } = await this.ensureConnected(alias);
    const consumer = await this.createTemporaryConsumer(alias);
    const messages: KafkaMessage[] = [];

    try {
      // Get topic offsets to find latest positions
      const offsets = await admin.fetchTopicOffsets(topicName);

      await consumer.subscribe({ topic: topicName, fromBeginning: false });

      // Calculate starting offsets (high - limit for each partition)
      const seekPositions = offsets.map((o) => ({
        partition: o.partition,
        offset: Math.max(0, parseInt(o.high) - Math.ceil(limit / offsets.length)).toString(),
      }));

      await consumer.run({
        autoCommit: false,
        eachMessage: async ({ partition, message }) => {
          messages.push({
            partition,
            offset: message.offset,
            timestamp: message.timestamp,
            key: message.key?.toString() || null,
            value: message.value?.toString() || null,
            headers: message.headers
              ? Object.fromEntries(
                  Object.entries(message.headers).map(([k, v]) => [
                    k,
                    v?.toString() || '',
                  ])
                )
              : undefined,
          });
        },
      });

      // Seek to calculated positions
      for (const pos of seekPositions) {
        consumer.seek({ topic: topicName, partition: pos.partition, offset: pos.offset });
      }

      // Wait for messages
      await new Promise((resolve) => setTimeout(resolve, 3000));
    } finally {
      await consumer.disconnect();
    }

    // Sort by timestamp descending and return latest N
    return messages
      .sort((a, b) => parseInt(b.timestamp) - parseInt(a.timestamp))
      .slice(0, limit);
  }

  /**
   * Searches for messages within a timestamp range.
   *
   * @param topicName - Topic name
   * @param fromTimestamp - Start timestamp (epoch milliseconds)
   * @param toTimestamp - End timestamp (epoch milliseconds)
   * @param limit - Maximum number of messages to return
   * @param alias - Optional connection alias to use
   * @returns Array of messages within the timestamp range
   */
  async searchMessagesByTimestamp(
    topicName: string,
    fromTimestamp: number,
    toTimestamp: number,
    limit: number,
    alias?: string
  ): Promise<KafkaMessage[]> {
    const { admin } = await this.ensureConnected(alias);
    const consumer = await this.createTemporaryConsumer(alias);
    const messages: KafkaMessage[] = [];

    try {
      // Find offsets for timestamp
      const offsetsByTimestamp = await admin.fetchTopicOffsetsByTimestamp(topicName, fromTimestamp);

      await consumer.subscribe({ topic: topicName, fromBeginning: false });

      await consumer.run({
        autoCommit: false,
        eachMessage: async ({ partition, message }) => {
          const msgTimestamp = parseInt(message.timestamp);
          if (msgTimestamp >= fromTimestamp && msgTimestamp <= toTimestamp) {
            messages.push({
              partition,
              offset: message.offset,
              timestamp: message.timestamp,
              key: message.key?.toString() || null,
              value: message.value?.toString() || null,
              headers: message.headers
                ? Object.fromEntries(
                    Object.entries(message.headers).map(([k, v]) => [
                      k,
                      v?.toString() || '',
                    ])
                  )
                : undefined,
            });

            if (messages.length >= limit) {
              consumer.pause([{ topic: topicName }]);
            }
          }
        },
      });

      // Seek to timestamp-based offsets
      for (const offsetInfo of offsetsByTimestamp) {
        if (offsetInfo.offset !== '-1') {
          consumer.seek({
            topic: topicName,
            partition: offsetInfo.partition,
            offset: offsetInfo.offset,
          });
        }
      }

      // Wait for messages
      await new Promise((resolve) => setTimeout(resolve, 5000));
    } finally {
      await consumer.disconnect();
    }

    return messages.slice(0, limit);
  }

  /**
   * Searches for messages by message key.
   *
   * Warning: This operation scans from the beginning and may be slow for large topics.
   *
   * @param topicName - Topic name
   * @param key - Key to search for
   * @param limit - Maximum number of messages to return
   * @param alias - Optional connection alias to use
   * @returns Array of messages with matching keys
   */
  async searchMessagesByKey(
    topicName: string,
    key: string,
    limit: number,
    alias?: string
  ): Promise<KafkaMessage[]> {
    const { admin } = await this.ensureConnected(alias);
    const consumer = await this.createTemporaryConsumer(alias);
    const messages: KafkaMessage[] = [];

    try {
      // Get topic offsets to start from beginning
      const offsets = await admin.fetchTopicOffsets(topicName);

      await consumer.subscribe({ topic: topicName, fromBeginning: true });

      await consumer.run({
        autoCommit: false,
        eachMessage: async ({ partition, message }) => {
          const msgKey = message.key?.toString() || '';
          if (msgKey === key || msgKey.includes(key)) {
            messages.push({
              partition,
              offset: message.offset,
              timestamp: message.timestamp,
              key: msgKey || null,
              value: message.value?.toString() || null,
              headers: message.headers
                ? Object.fromEntries(
                    Object.entries(message.headers).map(([k, v]) => [
                      k,
                      v?.toString() || '',
                    ])
                  )
                : undefined,
            });

            if (messages.length >= limit) {
              consumer.pause([{ topic: topicName }]);
            }
          }
        },
      });

      // Seek to beginning of all partitions
      for (const offset of offsets) {
        consumer.seek({ topic: topicName, partition: offset.partition, offset: offset.low });
      }

      // Wait for messages (with timeout)
      await new Promise((resolve) => setTimeout(resolve, 10000));
    } finally {
      await consumer.disconnect();
    }

    return messages.slice(0, limit);
  }

  /**
   * Searches for messages by content (value).
   *
   * Warning: This operation scans from the beginning and may be very slow for large topics.
   *
   * @param topicName - Topic name
   * @param searchText - Text to search for in message values
   * @param limit - Maximum number of messages to return
   * @param alias - Optional connection alias to use
   * @returns Array of messages containing the search text
   */
  async searchMessagesByContent(
    topicName: string,
    searchText: string,
    limit: number,
    alias?: string
  ): Promise<KafkaMessage[]> {
    const { admin } = await this.ensureConnected(alias);
    const consumer = await this.createTemporaryConsumer(alias);
    const messages: KafkaMessage[] = [];

    try {
      // Get topic offsets to start from beginning
      const offsets = await admin.fetchTopicOffsets(topicName);

      await consumer.subscribe({ topic: topicName, fromBeginning: true });

      await consumer.run({
        autoCommit: false,
        eachMessage: async ({ partition, message }) => {
          const msgValue = message.value?.toString() || '';
          if (msgValue.includes(searchText)) {
            messages.push({
              partition,
              offset: message.offset,
              timestamp: message.timestamp,
              key: message.key?.toString() || null,
              value: msgValue || null,
              headers: message.headers
                ? Object.fromEntries(
                    Object.entries(message.headers).map(([k, v]) => [
                      k,
                      v?.toString() || '',
                    ])
                  )
                : undefined,
            });

            if (messages.length >= limit) {
              consumer.pause([{ topic: topicName }]);
            }
          }
        },
      });

      // Seek to beginning of all partitions
      for (const offset of offsets) {
        consumer.seek({ topic: topicName, partition: offset.partition, offset: offset.low });
      }

      // Wait for messages (with timeout)
      await new Promise((resolve) => setTimeout(resolve, 10000));
    } finally {
      await consumer.disconnect();
    }

    return messages.slice(0, limit);
  }

  // ==================== Producer Operations ====================

  /**
   * Produces a message to a Kafka topic.
   *
   * @param topicName - Topic to send the message to
   * @param message - Message object containing key, value, and optional headers
   * @param alias - Optional connection alias to use
   * @returns Partition and offset where the message was written
   */
  async produceMessage(
    topicName: string,
    message: { key?: string; value: string; headers?: Record<string, string> },
    alias?: string
  ): Promise<{ partition: number; offset: string }> {
    const producer = await this.ensureProducer(alias);

    const result = await producer.send({
      topic: topicName,
      messages: [
        {
          key: message.key,
          value: message.value,
          headers: message.headers,
        },
      ],
    });

    const record = result[0];
    return {
      partition: record.partition,
      offset: record.baseOffset || '0',
    };
  }
}

// Register Kafka database type
registerDatabase(DatabaseType.Kafka, KafkaOperations);
