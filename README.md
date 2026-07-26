# DB Gateway MCP Server

English | [한국어](https://github.com/sijunkim/db-gateway/blob/main/README_KR.md)

An MCP (Model Context Protocol) server that lets AI agents interact with your databases directly.
Ships 145+ tools across 8 database engines.

## Supported Databases

| Database | Type | Tools | Highlights |
| :--- | :--- | ---: | :--- |
| MySQL | RDBMS | 16 | Query execution, schema introspection, process management |
| PostgreSQL | RDBMS | 16 | Query execution, schema introspection, execution plans |
| Redshift | Data Warehouse | 27 | Query execution, S3 COPY/UNLOAD, WLM management |
| MongoDB | Document DB | 14 | CRUD, aggregation, index management |
| Redis | In-Memory Store | 21 | Full String/Hash/List/Set/Sorted Set coverage |
| DynamoDB | AWS NoSQL | 13 | CRUD, batch, transactions |
| Elasticsearch | Search Engine | 19 | Query DSL search, aggregations, index management |
| Kafka | Event Streaming | 19 | Topic/consumer group management, message search |

## What It Enables

The point of DB Gateway is that **the agent discovers your schema itself and writes queries against the real structure** — instead of you pasting DDL into a prompt.

```
You: "Find users who signed up last month and never placed an order"

What the agent does:
  1. mysql_get_all_schemas          → reads every table definition
  2. mysql_get_table_relationships  → discovers the users ↔ orders foreign key
  3. mysql_execute_query            → runs a LEFT JOIN with the right conditions
  4. Interprets the result
```

RDBMS engines (MySQL, PostgreSQL, Redshift) expose structure through DDL; MongoDB infers it from a sample document via `mongodb_find_one`.

## Getting Started

### Requirements

- Node.js v18 or later
- npm

### Installation

Run it without installing:

```bash
npx db-gateway
```

Or install globally:

```bash
npm install -g db-gateway
db-gateway
```

### Configuration

Connection details are supplied as **one connection string per database engine**. Provide them through the `env` block of your MCP client config, or via a `.env` file in the working directory.

```env
# Which databases to enable (comma-separated) — only these tools are exposed
DBS="mysql,redis"

# Transport mode (stdio | sse, default: stdio)
TRANSPORT=stdio

MYSQL="mysql://root:password@127.0.0.1:3306/myapp?alias=dev&default=true"
REDIS="redis://:@127.0.0.1:6379/0?alias=dev&default=true"
```

**Connection string formats**

| Variable | Format |
| :--- | :--- |
| `MYSQL` | `mysql://user:password@host:port/database?alias=name` |
| `POSTGRESQL` | `postgresql://user:password@host:port/database?alias=name&ssl=true` |
| `REDIS` | `redis://:password@host:port/database?alias=name` |
| `MONGODB` | `mongodb://user:password@host:port/database?alias=name` |
| `REDSHIFT` | `redshift://user:password@host:port/database?alias=name&ssl=true` |
| `ELASTICSEARCH` | `elasticsearch://user:password@host:port?alias=name`, or `http(s)://host:port?alias=name` without auth |
| `KAFKA` | `kafka://user:password@broker1:port,broker2:port?alias=name&mechanism=plain` |

> [!IMPORTANT]
> `alias` is **required**. It is the name tools use to address a specific instance — omit it and that database fails to connect.

**Multiple instances** — separate connection strings with a semicolon (`;`) to register dev/qa/prod side by side. The connection marked `default=true` is used when a tool call omits an alias; without it, the first connection wins.

```env
MYSQL="mysql://root:password@10.0.1.100:3306/myapp?alias=dev&default=true;mysql://app_user:password@qa-rds.ap-northeast-2.rds.amazonaws.com:3306/myapp?alias=qa"
```

DynamoDB is the one exception — it uses discrete variables instead of a connection string:

```env
DYNAMODB_REGION="ap-northeast-2"
DYNAMODB_ACCESS_KEY_ID="your_access_key"
DYNAMODB_SECRET_ACCESS_KEY="your_secret_key"
# For a local DynamoDB instance
# DYNAMODB_ENDPOINT="http://localhost:8000"
```

See [`.env.example`](.env.example) for every available option.

### Read-Only Mode

Setting `READ_ONLY=true` **hides write tools from the tool list entirely** and restricts `*_execute_query` to SELECT-style statements. Use it when exposing a production database for inspection only.

```env
READ_ONLY=true
```

> [!TIP]
> Register your development and production gateways as **two separate MCP servers** and set `READ_ONLY=true` on the production one. The agent then has no way to modify production data — the write tools simply do not exist as far as it is concerned.

## Transport Modes

| Mode | Description | Use Case |
| :--- | :--- | :--- |
| `stdio` (default) | Communicates over stdin/stdout | Claude Desktop, local MCP clients |
| `sse` | Exposes an HTTP SSE endpoint | Remote deployment, team sharing |

### stdio Mode

The client launches the process directly:

```json
{
  "mcpServers": {
    "db-gateway": {
      "command": "npx",
      "args": ["-y", "db-gateway"],
      "env": {
        "DBS": "mysql,redis",
        "MYSQL": "mysql://root:password@127.0.0.1:3306/myapp?alias=dev&default=true",
        "REDIS": "redis://:@127.0.0.1:6379/0?alias=dev&default=true"
      }
    }
  }
}
```

### SSE Mode

Run the server separately and point the client at its URL:

```bash
TRANSPORT=sse db-gateway
```

```json
{
  "mcpServers": {
    "db-gateway": {
      "type": "sse",
      "url": "http://localhost:9091/sse"
    }
  }
}
```

## Team Sharing: Remote Deployment

Deploy DB Gateway to EC2 (or anywhere else) behind an Nginx reverse proxy, and teammates only need to register a URL.

### Architecture

```
Teammate A (Claude Code)  ──┐
Teammate B (Claude Code)  ──┼── HTTPS ──→ [Nginx Reverse Proxy] ──→ [DB Gateway :9091]
Teammate C (Cursor)       ──┘             mcp-dbgateway.your-domain.com
                                                    │
                                                    ├──→ [MySQL]
                                                    ├──→ [Redis]
                                                    ├──→ [Elasticsearch]
                                                    └──→ [Kafka]
```

### Nginx Configuration

```nginx
server {
    listen 443 ssl;
    server_name mcp-dbgateway.your-domain.com;

    ssl_certificate     /etc/letsencrypt/live/your-domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/your-domain.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:9091;

        # Required for SSE
        proxy_http_version 1.1;
        proxy_set_header Connection '';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Disable buffering so SSE events are flushed immediately
        proxy_buffering off;
        proxy_cache off;

        # Long timeouts — SSE connections are long-lived
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}

server {
    listen 80;
    server_name mcp-dbgateway.your-domain.com;
    return 301 https://$host$request_uri;
}
```

### Multi-Environment Setup

Split environments across subdomains:

| Subdomain | Purpose |
| :--- | :--- |
| `mcp-dev-dbgateway.your-domain.com` | Development database |
| `mcp-stg-dbgateway.your-domain.com` | Staging database |
| `mcp-prd-dbgateway.your-domain.com` | Production database (read-only recommended) |

### Process Management (PM2)

```bash
# Install PM2
npm install -g pm2

# Start the server
pm2 start db-gateway --name "db-gateway"

# Check status / tail logs
pm2 status
pm2 logs db-gateway

# Restart automatically on boot
pm2 startup
pm2 save
```

## How an MCP Client Runs This Server

Understanding the process model matters, because it determines how long your database connections live.

**In stdio mode**, the MCP client owns the process. Claude Code spawns `npx db-gateway` when a session starts, talks to it over stdin/stdout, and kills it when the session ends. Consequences:

- **Connection lifetime is bounded by the session.** Every new session pays the cost of establishing pools again; nothing is shared between sessions.
- **One server process per client.** Two Claude Code windows means two gateways, each with its own pools — the database sees twice the connections.
- **stdout is reserved for the protocol.** All logging goes to stderr, which is why `console.log` is redirected at startup.

**In SSE mode**, you own the process. The gateway stays up across sessions, pools survive between them, and every client shares the same connections.

### Where the logs go

In stdio mode the server's stderr is captured by the client, not shown in your terminal. Claude Code writes it to:

```
~/Library/Caches/claude-cli-nodejs/<project-path>/mcp-logs-<server-name>/*.jsonl
```

That file records tool calls and their durations, plus the server's stderr **from startup**. Per-call server output (formatted SQL, `▶`/`✔` markers) is not captured there — to watch that live, run the gateway in SSE mode where stderr goes to your terminal or to `pm2 logs`.

## Connection Management

Not every engine is managed the same way. Which strategy applies depends on what the underlying driver already handles.

| Strategy | Engines | Per-instance state | Health check | Idle timeout |
| :--- | :--- | :--- | :---: | :---: |
| **Connection pool** | MySQL, PostgreSQL, Redshift | Pool per alias | ✓ every call | ✓ |
| **Persistent client** | Redis, Elasticsearch, Kafka | Client per alias | driver's own | ✓ |
| **Single connection** | MongoDB, DynamoDB | One client (alias fixed to `default`) | on use | ✓ |

> [!NOTE]
> Multiple instances per engine (`alias=dev;alias=qa`) are supported by the pool and persistent-client strategies. MongoDB and DynamoDB hold a single connection regardless.

### What happens on every tool call (pool strategy)

```
tool call
   ├─ Is a pool being created right now?  → await that promise (no duplicate pools)
   ├─ Does a healthy pool exist?          → ping with a 5s timeout
   │     ├─ healthy   → reset idle timer, use it
   │     └─ unhealthy → close it, build a new one
   └─ No pool?                            → create, verify with a ping, register
```

Two details worth knowing:

- **Concurrent calls cannot create duplicate pools.** The first caller stores its in-flight promise; everyone else awaits the same one. Health checks are deduplicated the same way, so ten simultaneous queries produce one ping, not ten.
- **A dead connection heals itself.** If the database restarted or a firewall dropped the TCP session, the ping fails, the stale pool is discarded, and a fresh one is built — within the same tool call. You do not need to restart the gateway.

### Idle timeout

After **5 minutes** of inactivity (default), a pool is closed and removed. The next call rebuilds it. This keeps an idle agent session from holding database connections open indefinitely.

Override per connection with the `idleTimeout` query parameter, in milliseconds:

```env
MYSQL="mysql://<user>:<password>@<host>:3306/<db>?alias=dev&idleTimeout=900000"
```

### Pool defaults

| Setting | Default | Query parameter |
| :--- | :--- | :--- |
| Max connections in pool | `10` | `connectionLimit` |
| Connect timeout | `10000` ms | `connectTimeout` |
| Idle timeout | `300000` ms (5 min) | `idleTimeout` |
| Health check timeout | `5000` ms | — |
| Queue limit when pool is exhausted | unlimited | — |

> [!IMPORTANT]
> `connectionLimit` is **per alias, per gateway process**. In stdio mode each client session runs its own process, so the load your database actually sees is `connectionLimit × number of concurrent sessions`. Size it accordingly, or run one shared gateway in SSE mode.

### Startup behavior

Databases listed in `DBS` are connected at startup, but **a failure does not stop the server** — it logs the error and continues with whatever connected. A gateway configured for MySQL and Kafka still serves MySQL tools if Kafka is unreachable. Check what actually came up with `*_list_connections`, or `GET /health` in SSE mode.

## Tool Reference

### MySQL (16 tools)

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

### PostgreSQL (16 tools)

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

### Redshift (27 tools)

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

### Redis (21 tools)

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

### MongoDB (14 tools)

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

### DynamoDB (13 tools)

| Tool | Description |
| :--- | :--- |
| `dynamodb_list_tables` / `dynamodb_describe_table` | Inspect tables |
| `dynamodb_create_table` / `dynamodb_delete_table` | Manage tables |
| `dynamodb_get_item` / `dynamodb_put_item` | Read and write items |
| `dynamodb_update_item` / `dynamodb_delete_item` | Update and delete items |
| `dynamodb_query` / `dynamodb_scan` | Query and scan |
| `dynamodb_batch_get_item` / `dynamodb_batch_write_item` | Batch operations |
| `dynamodb_transact_write_items` | Transactional writes |

### Elasticsearch (19 tools)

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

### Kafka (19 tools)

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

## Health Check

Available in SSE mode:

```
GET /health
```

```json
{
  "status": "ok",
  "databases": ["mysql", "redis", "elasticsearch"],
  "activeSessions": 2
}
```

## License

MIT
