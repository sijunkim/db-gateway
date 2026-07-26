# Tool Reference

Complete list of tools exposed by each engine. Only the databases listed in `DBS` are registered at runtime.

[← Back to README](../README.md)

## MySQL (16 tools)

| Tool | Description |
| :--- | :--- |
| `mysql_execute_query` | Execute a SQL query |
| `mysql_show_tables` | List tables |
| `mysql_describe_table` | Describe table structure |
| `mysql_list_databases` | List databases |
| `mysql_use_database` | Switch the active database |
| `mysql_get_schema` | Get a table's DDL (CREATE TABLE) |
| `mysql_get_all_schemas` | Get DDL for every table at once |
| `mysql_get_table_relationships` | Map table relationships via foreign keys |
| `mysql_show_processlist` | List running processes |
| `mysql_explain_query` | Analyze a query execution plan |
| `mysql_list_indexes` | List indexes on a table |
| `mysql_table_stats` | Table statistics |
| `mysql_show_status` | Server status variables |
| `mysql_show_variables` | Server system variables |
| `mysql_kill_process` | Terminate a process |
| `mysql_list_connections` | List registered connections |

## PostgreSQL (16 tools)

| Tool | Description |
| :--- | :--- |
| `postgresql_execute_query` | Execute a SQL query |
| `postgresql_show_tables` | List tables (public schema) |
| `postgresql_describe_table` | Describe table structure |
| `postgresql_list_databases` | List databases |
| `postgresql_use_database` | Switch database (reconnects) |
| `postgresql_get_schema` | Get a table's schema |
| `postgresql_get_all_schemas` | Get every table schema at once |
| `postgresql_get_table_relationships` | Map table relationships via foreign keys |
| `postgresql_show_processlist` | List active sessions |
| `postgresql_explain_query` | Analyze a query execution plan (JSON) |
| `postgresql_list_indexes` | List indexes on a table |
| `postgresql_table_stats` | Table statistics |
| `postgresql_show_status` | Database status |
| `postgresql_show_variables` | Server configuration parameters |
| `postgresql_kill_process` | Terminate a backend process |
| `postgresql_list_connections` | List registered connections |

## Redshift (27 tools)

| Tool | Description |
| :--- | :--- |
| `redshift_execute_query` | Execute a SQL query |
| `redshift_show_tables` | List tables |
| `redshift_describe_table` | Describe table structure |
| `redshift_use_database` | Switch the active database |
| `redshift_list_databases` | List databases |
| `redshift_get_schema` | Get a table's DDL |
| `redshift_list_schemas` | List schemas |
| `redshift_create_schema` | Create a schema |
| `redshift_drop_schema` | Drop a schema |
| `redshift_get_table_dist_style` | Get distribution style and key |
| `redshift_get_table_sort_keys` | Get sort keys |
| `redshift_get_table_encoding` | Get column encoding and compression |
| `redshift_get_table_constraints` | Get PK/FK/UNIQUE constraints |
| `redshift_copy_from_s3` | Load data from S3 |
| `redshift_unload_to_s3` | Unload query results to S3 |
| `redshift_vacuum` | Run VACUUM |
| `redshift_analyze` | Run ANALYZE |
| `redshift_truncate_table` | Truncate a table |
| `redshift_get_running_queries` | List running queries |
| `redshift_get_query_history` | Query history |
| `redshift_get_query_plan` | Get a query execution plan |
| `redshift_cancel_query` | Cancel a running query |
| `redshift_get_locks` | Inspect table locks |
| `redshift_get_table_stats` | Table statistics |
| `redshift_get_disk_usage` | Disk usage |
| `redshift_get_cluster_info` | Cluster information |
| `redshift_get_node_info` | Node and disk information |

## Redis (21 tools)

| Tool | Description |
| :--- | :--- |
| `redis_get` / `redis_set` / `redis_del` | Get, set, and delete keys |
| `redis_incr` / `redis_decr` | Increment and decrement integers |
| `redis_hget` / `redis_hset` / `redis_hgetall` / `redis_hdel` | Hash field operations |
| `redis_lpush` / `redis_rpush` / `redis_lpop` / `redis_rpop` / `redis_lrange` | List operations |
| `redis_sadd` / `redis_srem` / `redis_smembers` / `redis_sismember` | Set operations |
| `redis_zadd` / `redis_zrange` / `redis_zrem` | Sorted set operations |
| `redis_keys` / `redis_scan` | Key lookup (prefer `scan`) |
| `redis_expire` / `redis_ttl` | TTL management |
| `redis_info` / `redis_dbsize` / `redis_type` | Server information |

## MongoDB (14 tools)

| Tool | Description |
| :--- | :--- |
| `mongodb_list_databases` / `mongodb_list_collections` | List databases and collections |
| `mongodb_find_one` / `mongodb_find_many` | Read documents |
| `mongodb_insert_one` / `mongodb_insert_many` | Insert documents |
| `mongodb_update_one` / `mongodb_update_many` | Update documents |
| `mongodb_delete_one` / `mongodb_delete_many` | Delete documents |
| `mongodb_aggregate` | Run an aggregation pipeline |
| `mongodb_count` / `mongodb_distinct` | Count and distinct values |
| `mongodb_collection_stats` / `mongodb_list_indexes` / `mongodb_create_index` | Statistics and index management |

## DynamoDB (13 tools)

| Tool | Description |
| :--- | :--- |
| `dynamodb_list_tables` / `dynamodb_describe_table` | Inspect tables |
| `dynamodb_create_table` / `dynamodb_delete_table` | Manage tables |
| `dynamodb_get_item` / `dynamodb_put_item` | Read and write items |
| `dynamodb_update_item` / `dynamodb_delete_item` | Update and delete items |
| `dynamodb_query` / `dynamodb_scan` | Query and scan |
| `dynamodb_batch_get_item` / `dynamodb_batch_write_item` | Batch operations |
| `dynamodb_transact_write_items` | Transactional writes |

## Elasticsearch (19 tools)

| Tool | Description |
| :--- | :--- |
| `elasticsearch_get_cluster_health` / `elasticsearch_get_cluster_info` | Cluster status |
| `elasticsearch_list_indices` / `elasticsearch_get_index` | List and inspect indices |
| `elasticsearch_get_mapping` / `elasticsearch_get_index_settings` | Mappings and settings |
| `elasticsearch_create_index` / `elasticsearch_delete_index` / `elasticsearch_refresh_index` | Index management |
| `elasticsearch_search` / `elasticsearch_count` / `elasticsearch_aggregate` | Search and aggregation |
| `elasticsearch_get_document` / `elasticsearch_index_document` / `elasticsearch_update_document` / `elasticsearch_delete_document` | Document CRUD |
| `elasticsearch_bulk` | Bulk operations |
| `elasticsearch_list_aliases` / `elasticsearch_create_alias` / `elasticsearch_delete_alias` | Alias management |

## Kafka (19 tools)

| Tool | Description |
| :--- | :--- |
| `kafka_list_topics` / `kafka_describe_topic` | Inspect topics |
| `kafka_create_topic` / `kafka_delete_topic` | Create and delete topics |
| `kafka_get_topic_offsets` / `kafka_get_topic_config` / `kafka_alter_topic_config` | Topic configuration |
| `kafka_add_partitions` | Add partitions |
| `kafka_list_consumer_groups` / `kafka_describe_consumer_group` | Inspect consumer groups |
| `kafka_get_consumer_group_offsets` / `kafka_reset_consumer_offsets` | Offset management |
| `kafka_delete_consumer_group` | Delete a consumer group |
| `kafka_get_cluster_info` | Cluster information |
| `kafka_get_messages` / `kafka_get_latest_messages` | Read messages |
| `kafka_search_messages_by_timestamp` / `kafka_search_messages_by_key` / `kafka_search_messages_by_content` | Search messages |
| `kafka_produce_message` | Publish a message |

