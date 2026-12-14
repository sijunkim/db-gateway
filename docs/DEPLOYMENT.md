# Deployment

Running the gateway as a long-lived server so several clients can share it.

[← Back to README](../README.md)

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

> [!WARNING]
> The SSE server has no authentication and listens on every network interface (port `9091` by default). Anyone who can reach the port can call every tool with the gateway's database credentials. On a shared host, block the port with a firewall so only the reverse proxy can reach it, and put authentication in front of it (Nginx `auth_basic`, an IP allowlist, or a VPN). Expose production only with `READ_ONLY=true` and a read-only database account.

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

