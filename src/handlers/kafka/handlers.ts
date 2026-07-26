import { KafkaSpecificOperations } from '../../database/kafka/KafkaSpecificOperations';
import { getAlias, ToolArguments, ToolHandlerMap } from '../types';

/**
 * Creates a map of Kafka tool handlers that handle various Kafka operations.
 *
 * This factory function generates handlers for Kafka-specific operations including:
 * - Connection management (list connections)
 * - Topic management (list, describe, create, delete, configure, add partitions)
 * - Consumer group operations (list, describe, get offsets, reset offsets, delete)
 * - Cluster information retrieval
 * - Message operations (get, search by timestamp/key/content, get latest)
 * - Producer operations (produce messages)
 *
 * All handlers support an optional `alias` parameter to specify which Kafka
 * connection to use when multiple connections are configured.
 *
 * @param operations - The KafkaSpecificOperations instance that provides Kafka functionality
 * @returns A map of tool names to their corresponding async handler functions
 *
 * @example
 * ```typescript
 * const operations = new KafkaOperations();
 * const handlers = createKafkaToolHandlers(operations);
 *
 * // Execute a handler with default connection
 * const result = await handlers.kafka_list_topics({});
 *
 * // Execute with specific connection alias
 * const messages = await handlers.kafka_get_latest_messages({
 *   topic_name: 'user-events',
 *   limit: 10,
 *   alias: 'production'
 * });
 * ```
 */
export function createKafkaToolHandlers(
  operations: KafkaSpecificOperations,
): ToolHandlerMap {
  return {
    // Connection Management
    kafka_list_connections: async (): Promise<unknown> => {
      return operations.listConnections();
    },

    // Topic Operations
    kafka_list_topics: async (args: ToolArguments): Promise<unknown> => {
      return operations.listTopics(getAlias(args));
    },

    kafka_describe_topic: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      if (!topicName) {
        throw new Error('topic_name is required');
      }
      const result = await operations.describeTopic(topicName, getAlias(args));
      if (!result) {
        throw new Error(`Topic '${topicName}' not found`);
      }
      return result;
    },

    kafka_get_topic_offsets: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      if (!topicName) {
        throw new Error('topic_name is required');
      }
      return operations.getTopicOffsets(topicName, getAlias(args));
    },

    kafka_create_topic: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      if (!topicName) {
        throw new Error('topic_name is required');
      }
      await operations.createTopic(
        topicName,
        {
          numPartitions: args.num_partitions as number | undefined,
          replicationFactor: args.replication_factor as number | undefined,
          configEntries: args.config_entries as Record<string, string> | undefined,
        },
        getAlias(args),
      );
      return { success: true, message: `Topic '${topicName}' created successfully` };
    },

    kafka_delete_topic: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      if (!topicName) {
        throw new Error('topic_name is required');
      }
      await operations.deleteTopic(topicName, getAlias(args));
      return { success: true, message: `Topic '${topicName}' deleted successfully` };
    },

    kafka_get_topic_config: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      if (!topicName) {
        throw new Error('topic_name is required');
      }
      return operations.getTopicConfig(topicName, getAlias(args));
    },

    kafka_alter_topic_config: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      const configs = args.configs as Record<string, string>;
      if (!topicName) {
        throw new Error('topic_name is required');
      }
      if (!configs || Object.keys(configs).length === 0) {
        throw new Error('configs is required and must not be empty');
      }
      await operations.alterTopicConfig(topicName, configs, getAlias(args));
      return { success: true, message: `Topic '${topicName}' configuration updated successfully` };
    },

    kafka_add_partitions: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      const numPartitions = args.num_partitions as number;
      if (!topicName) {
        throw new Error('topic_name is required');
      }
      if (!numPartitions) {
        throw new Error('num_partitions is required');
      }
      await operations.addPartitions(topicName, numPartitions, getAlias(args));
      return { success: true, message: `Topic '${topicName}' partitions increased to ${numPartitions}` };
    },

    // Consumer Group Operations
    kafka_list_consumer_groups: async (args: ToolArguments): Promise<unknown> => {
      return operations.listConsumerGroups(getAlias(args));
    },

    kafka_describe_consumer_group: async (args: ToolArguments): Promise<unknown> => {
      const groupId = args.group_id as string;
      if (!groupId) {
        throw new Error('group_id is required');
      }
      const result = await operations.describeConsumerGroup(groupId, getAlias(args));
      if (!result) {
        throw new Error(`Consumer group '${groupId}' not found`);
      }
      return result;
    },

    kafka_get_consumer_group_offsets: async (args: ToolArguments): Promise<unknown> => {
      const groupId = args.group_id as string;
      const topicName = args.topic_name as string;
      if (!groupId) {
        throw new Error('group_id is required');
      }
      if (!topicName) {
        throw new Error('topic_name is required');
      }
      return operations.getConsumerGroupOffsets(groupId, topicName, getAlias(args));
    },

    kafka_reset_consumer_offsets: async (args: ToolArguments): Promise<unknown> => {
      const groupId = args.group_id as string;
      const topicName = args.topic_name as string;
      const resetTo = args.reset_to as 'earliest' | 'latest' | undefined;
      const timestamp = args.timestamp as number | undefined;
      const offset = args.offset as string | undefined;
      const partitions = args.partitions as number[] | undefined;

      if (!groupId) {
        throw new Error('group_id is required');
      }
      if (!topicName) {
        throw new Error('topic_name is required');
      }
      if (!resetTo && !timestamp && !offset) {
        throw new Error('Either reset_to, timestamp, or offset must be provided');
      }

      await operations.resetConsumerOffsets(
        groupId,
        topicName,
        {
          resetTo,
          timestamp,
          offset,
          partitions,
        },
        getAlias(args),
      );
      return {
        success: true,
        message: `Consumer group '${groupId}' offsets reset successfully for topic '${topicName}'`,
      };
    },

    kafka_delete_consumer_group: async (args: ToolArguments): Promise<unknown> => {
      const groupId = args.group_id as string;
      if (!groupId) {
        throw new Error('group_id is required');
      }
      await operations.deleteConsumerGroup(groupId, getAlias(args));
      return { success: true, message: `Consumer group '${groupId}' deleted successfully` };
    },

    // Cluster Operations
    kafka_get_cluster_info: async (args: ToolArguments): Promise<unknown> => {
      return operations.getClusterInfo(getAlias(args));
    },

    // Message Operations
    kafka_get_messages: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      const partition = args.partition as number;
      const offset = args.offset as string;
      const limit = Math.min((args.limit as number) || 10, 100);

      if (!topicName) {
        throw new Error('topic_name is required');
      }
      if (partition === undefined || partition === null) {
        throw new Error('partition is required');
      }
      if (!offset) {
        throw new Error('offset is required');
      }

      return operations.getMessages(topicName, partition, offset, limit, getAlias(args));
    },

    kafka_get_latest_messages: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      const limit = Math.min((args.limit as number) || 10, 100);

      if (!topicName) {
        throw new Error('topic_name is required');
      }

      return operations.getLatestMessages(topicName, limit, getAlias(args));
    },

    kafka_search_messages_by_timestamp: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      const fromTimestamp = args.from_timestamp as number;
      const toTimestamp = args.to_timestamp as number;
      const limit = Math.min((args.limit as number) || 10, 100);

      if (!topicName) {
        throw new Error('topic_name is required');
      }
      if (!fromTimestamp) {
        throw new Error('from_timestamp is required');
      }
      if (!toTimestamp) {
        throw new Error('to_timestamp is required');
      }

      return operations.searchMessagesByTimestamp(
        topicName,
        fromTimestamp,
        toTimestamp,
        limit,
        getAlias(args),
      );
    },

    kafka_search_messages_by_key: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      const key = args.key as string;
      const limit = Math.min((args.limit as number) || 10, 100);

      if (!topicName) {
        throw new Error('topic_name is required');
      }
      if (!key) {
        throw new Error('key is required');
      }

      return operations.searchMessagesByKey(topicName, key, limit, getAlias(args));
    },

    kafka_search_messages_by_content: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      const searchText = args.search_text as string;
      const limit = Math.min((args.limit as number) || 10, 100);

      if (!topicName) {
        throw new Error('topic_name is required');
      }
      if (!searchText) {
        throw new Error('search_text is required');
      }

      return operations.searchMessagesByContent(topicName, searchText, limit, getAlias(args));
    },

    // Producer Operations
    kafka_produce_message: async (args: ToolArguments): Promise<unknown> => {
      const topicName = args.topic_name as string;
      const value = args.value as string;
      const key = args.key as string | undefined;
      const headers = args.headers as Record<string, string> | undefined;

      if (!topicName) {
        throw new Error('topic_name is required');
      }
      if (!value) {
        throw new Error('value is required');
      }

      return operations.produceMessage(topicName, { key, value, headers }, getAlias(args));
    },
  };
}
