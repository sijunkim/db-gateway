import { Tool } from '../types';
import { registerTools, withConnectionAlias } from '../ToolRegistry';
import { DatabaseType } from '../../database/types';

/**
 * Kafka tool definitions for the DB Gateway MCP server.
 * Provides comprehensive Apache Kafka operations including:
 * - Topic operations (list, describe, create, delete, configure, add partitions)
 * - Consumer group management (list, describe, get offsets, reset offsets, delete)
 * - Cluster information
 * - Message operations (get messages, search by timestamp/key/content, produce)
 *
 * @example
 * ```typescript
 * // List topics
 * const topics = await executeTool('kafka_list_topics', {});
 *
 * // Produce a message
 * await executeTool('kafka_produce_message', {
 *   topic_name: 'events',
 *   value: JSON.stringify({ event: 'user.signup' }),
 *   key: 'user123'
 * });
 *
 * // Get latest messages
 * const messages = await executeTool('kafka_get_latest_messages', {
 *   topic_name: 'events',
 *   limit: 10
 * });
 * ```
 */
export const kafkaToolDefinitions: readonly Tool[] = withConnectionAlias(
  [
  // Topic Operations
  {
    name: 'kafka_list_topics',
    description: 'List all topics in the Kafka cluster (excludes internal topics starting with __)',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'kafka_describe_topic',
    description:
      'Get detailed information about a Kafka topic including partitions, leaders, and replicas',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic to describe',
        },
      },
      required: ['topic_name'],
    },
  },
  {
    name: 'kafka_get_topic_offsets',
    description:
      'Get offset information for each partition of a topic (current, high, low watermarks)',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
      },
      required: ['topic_name'],
    },
  },
  {
    name: 'kafka_create_topic',
    description: 'Create a new Kafka topic with specified partitions and replication factor',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic to create',
        },
        num_partitions: {
          type: 'number',
          description: 'Number of partitions (default: 1)',
        },
        replication_factor: {
          type: 'number',
          description: 'Replication factor (default: 1)',
        },
        config_entries: {
          type: 'object',
          description: 'Optional topic configuration (e.g., retention.ms, cleanup.policy)',
        },
      },
      required: ['topic_name'],
    },
  },
  {
    name: 'kafka_delete_topic',
    description:
      'Delete a Kafka topic (WARNING: This permanently removes the topic and all its data)',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic to delete',
        },
      },
      required: ['topic_name'],
    },
  },
  {
    name: 'kafka_get_topic_config',
    description: 'Get configuration settings for a Kafka topic (retention, cleanup policy, etc.)',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
      },
      required: ['topic_name'],
    },
  },
  {
    name: 'kafka_alter_topic_config',
    description: 'Modify configuration settings for a Kafka topic',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
        configs: {
          type: 'object',
          description:
            'Configuration key-value pairs to set (e.g., { \'retention.ms\': \'86400000\' })',
        },
      },
      required: ['topic_name', 'configs'],
    },
  },
  {
    name: 'kafka_add_partitions',
    description: 'Increase the number of partitions for a topic (cannot decrease partitions)',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
        num_partitions: {
          type: 'number',
          description: 'New total number of partitions (must be greater than current)',
        },
      },
      required: ['topic_name', 'num_partitions'],
    },
  },

  // Consumer Group Operations
  {
    name: 'kafka_list_consumer_groups',
    description: 'List all consumer groups in the Kafka cluster',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'kafka_describe_consumer_group',
    description:
      'Get detailed information about a consumer group including members and their assignments',
    inputSchema: {
      type: 'object',
      properties: {
        group_id: {
          type: 'string',
          description: 'Consumer group ID',
        },
      },
      required: ['group_id'],
    },
  },
  {
    name: 'kafka_get_consumer_group_offsets',
    description: 'Get committed offsets for a consumer group on a specific topic',
    inputSchema: {
      type: 'object',
      properties: {
        group_id: {
          type: 'string',
          description: 'Consumer group ID',
        },
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
      },
      required: ['group_id', 'topic_name'],
    },
  },
  {
    name: 'kafka_reset_consumer_offsets',
    description:
      'Reset consumer group offsets for reprocessing messages. Group must be inactive (no running consumers)',
    inputSchema: {
      type: 'object',
      properties: {
        group_id: {
          type: 'string',
          description: 'Consumer group ID',
        },
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
        reset_to: {
          type: 'string',
          enum: ['earliest', 'latest'],
          description: 'Reset to \'earliest\' (beginning) or \'latest\' (end)',
        },
        timestamp: {
          type: 'number',
          description:
            'Reset to specific timestamp in milliseconds (Unix epoch). Overrides reset_to',
        },
        offset: {
          type: 'string',
          description: 'Reset to specific offset. Overrides reset_to and timestamp',
        },
        partitions: {
          type: 'array',
          items: { type: 'number' },
          description: 'Specific partitions to reset (default: all partitions)',
        },
      },
      required: ['group_id', 'topic_name'],
    },
  },
  {
    name: 'kafka_delete_consumer_group',
    description: 'Delete a consumer group. Group must be inactive (no running consumers)',
    inputSchema: {
      type: 'object',
      properties: {
        group_id: {
          type: 'string',
          description: 'Consumer group ID to delete',
        },
      },
      required: ['group_id'],
    },
  },

  // Cluster Operations
  {
    name: 'kafka_get_cluster_info',
    description: 'Get Kafka cluster information including brokers, controller, and cluster ID',
    inputSchema: { type: 'object', properties: {} },
  },

  // Message Operations
  {
    name: 'kafka_get_messages',
    description: 'Read messages from a specific partition starting from a given offset',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
        partition: {
          type: 'number',
          description: 'Partition number to read from',
        },
        offset: {
          type: 'string',
          description: 'Starting offset (e.g., \'0\', \'100\')',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of messages to retrieve (default: 10, max: 100)',
        },
      },
      required: ['topic_name', 'partition', 'offset'],
    },
  },
  {
    name: 'kafka_get_latest_messages',
    description: 'Get the most recent messages from a topic across all partitions',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of messages to retrieve (default: 10, max: 100)',
        },
      },
      required: ['topic_name'],
    },
  },
  {
    name: 'kafka_search_messages_by_timestamp',
    description: 'Search for messages within a specific time range',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
        from_timestamp: {
          type: 'number',
          description: 'Start timestamp in milliseconds (Unix epoch)',
        },
        to_timestamp: {
          type: 'number',
          description: 'End timestamp in milliseconds (Unix epoch)',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of messages to retrieve (default: 10, max: 100)',
        },
      },
      required: ['topic_name', 'from_timestamp', 'to_timestamp'],
    },
  },
  {
    name: 'kafka_search_messages_by_key',
    description:
      'Search for messages by key (exact match or contains). Scans from beginning of topic',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
        key: {
          type: 'string',
          description: 'Message key to search for',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of messages to retrieve (default: 10, max: 100)',
        },
      },
      required: ['topic_name', 'key'],
    },
  },
  {
    name: 'kafka_search_messages_by_content',
    description:
      'Search for messages by content (value contains search text). Scans from beginning of topic',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
        search_text: {
          type: 'string',
          description: 'Text to search for in message values',
        },
        limit: {
          type: 'number',
          description: 'Maximum number of messages to retrieve (default: 10, max: 100)',
        },
      },
      required: ['topic_name', 'search_text'],
    },
  },

  // Producer Operations
  {
    name: 'kafka_produce_message',
    description: 'Produce a message to a Kafka topic (for testing purposes)',
    inputSchema: {
      type: 'object',
      properties: {
        topic_name: {
          type: 'string',
          description: 'Name of the topic',
        },
        value: {
          type: 'string',
          description: 'Message value (content)',
        },
        key: {
          type: 'string',
          description: 'Optional message key for partitioning',
        },
        headers: {
          type: 'object',
          description: 'Optional message headers as key-value pairs',
        },
      },
      required: ['topic_name', 'value'],
    },
  },
  {
    name: 'kafka_list_connections',
    description: 'List all configured Kafka connections with their status (connected/disconnected)',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  ],
  'Kafka connection alias (optional, uses default if omitted)',
);

/**
 * Register Kafka tools with the tool registry.
 * This makes all Kafka operations available through the MCP server.
 */
registerTools(DatabaseType.Kafka, kafkaToolDefinitions);
