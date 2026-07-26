# Connection Management

How the gateway holds database connections, and what that means for your database.

[← Back to README](../README.md)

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

## Strategies by engine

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

