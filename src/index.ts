#!/usr/bin/env node
import './env';

// package.json is the single source of truth for the version, so the MCP server
// version can never drift from the published one
const { name: PACKAGE_NAME, version: PACKAGE_VERSION } = require('../package.json') as {
  name: string;
  version: string;
};

// Determine transport mode early - stdio requires stderr redirect before any logging
const TRANSPORT_MODE = (process.env.TRANSPORT || 'stdio').toLowerCase();

// stdio mode: stdout is reserved for MCP protocol traffic, so redirect console.log to stderr
if (TRANSPORT_MODE === 'stdio') {
  console.log = console.error;
}

// Global error handlers to prevent process crash from unhandled errors
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error.message);
  logger.error(error.stack ?? '');
  // Keep the process running - do not exit
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise);
  logger.error('Reason:', reason);
  // Keep the process running - do not exit
});

import express, { Request, Response } from 'express';
import http from 'http';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import { createDatabase } from './database/databaseFactory';
import { toolDefinitions } from './tools/index';
import { createToolHandlers, DatabaseConnectionMap } from './handlers/toolHandlers';
import { getDatabaseTypes } from './config';
import { logger } from './utils/logger';
import { isReadOnly, isAllowedInReadOnly, assertReadOnlyAllowed } from './security/readOnly';

const PORT = process.env.PORT || 9091;
const SSE_HEARTBEAT_INTERVAL_MS = 15000; // Heartbeat every 15s
const HTTP_KEEP_ALIVE_TIMEOUT_MS = 0; // SSE needs an unlimited keep-alive
const HTTP_HEADERS_TIMEOUT_MS = 0; // SSE needs an unlimited headers timeout
const TCP_KEEP_ALIVE_INITIAL_DELAY_MS = 10000; // TCP keep-alive initial delay (10s)

/**
 * Initializes database connections for all configured database types.
 * Partial connections are allowed - individual failures don't prevent startup.
 */
async function initDatabaseConnections(): Promise<DatabaseConnectionMap> {
  const connections: DatabaseConnectionMap = {};
  const dbTypes = getDatabaseTypes();

  for (const dbType of dbTypes) {
    try {
      const db = createDatabase(dbType);
      await db.connect();
      connections[dbType] = db;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error(`Failed to initialize ${dbType}:`, errorMessage);
    }
  }

  if (Object.keys(connections).length === 0) {
    logger.log(
      'No databases configured to connect. Please set the DBS environment variable.',
    );
  } else {
    logger.log(
      `Successfully initialized database types: ${Object.keys(connections).join(', ')}`,
    );
  }

  return connections;
}

/**
 * Creates and configures the MCP server with tool handlers.
 */
function createMcpServer(connections: DatabaseConnectionMap): Server {
  const mcpServer = new Server(
    { name: PACKAGE_NAME, version: PACKAGE_VERSION },
    { capabilities: { tools: {} } },
  );

  const toolHandlers = createToolHandlers(connections);

  mcpServer.setRequestHandler(ListToolsRequestSchema, async () => {
    logger.log('Tools list requested');
    const tools = isReadOnly()
      ? toolDefinitions.filter((tool) => isAllowedInReadOnly(tool.name))
      : toolDefinitions;
    return { tools };
  });

  mcpServer.setRequestHandler(CallToolRequestSchema, async (request) => {
    const toolName = request.params.name;
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;

    logger.toolCall(toolName, args);

    const handler = toolHandlers[toolName];
    if (!handler) {
      throw new Error(`Unknown tool: ${toolName}`);
    }

    const startTime = Date.now();
    try {
      assertReadOnlyAllowed(toolName, args);
      const result = await handler(args);
      logger.toolResult(toolName, Date.now() - startTime, false);
      return {
        content: [
          {
            type: 'text',
            text:
              typeof result === 'string'
                ? result
                : JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      logger.toolResult(toolName, Date.now() - startTime, true);
      logger.error(`Error executing tool ${toolName}:`, message);
      return {
        content: [{ type: 'text', text: `Error: ${message}` }],
        isError: true,
      };
    }
  });

  return mcpServer;
}

/**
 * Starts the server in stdio transport mode.
 * Communicates via stdin/stdout - suitable for Claude Desktop and similar clients.
 */
async function startStdioServer(
  mcpServer: Server,
  connections: DatabaseConnectionMap,
): Promise<void> {
  const transport = new StdioServerTransport();

  const cleanup = async (): Promise<void> => {
    logger.log('Shutting down gracefully...');
    await mcpServer.close();
    for (const db of Object.values(connections)) {
      await db.disconnect();
    }
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  await mcpServer.connect(transport);
  logger.log('DB Gateway MCP Server running on stdio');
}

/**
 * Starts the server in SSE transport mode.
 * Runs an Express HTTP server with SSE endpoints - suitable for network clients.
 */
async function startSseServer(
  createServer: () => Server,
  connections: DatabaseConnectionMap,
): Promise<void> {
  const app = express();
  app.use(express.json());

  // Store active transports and heartbeat intervals by session ID
  const transports = new Map<string, SSEServerTransport>();
  const heartbeatIntervals = new Map<string, NodeJS.Timeout>();

  /**
   * Starts a heartbeat interval for the given SSE session.
   * Sends a comment ping every SSE_HEARTBEAT_INTERVAL_MS to keep the connection alive.
   */
  const startHeartbeat = (sessionId: string, res: Response): void => {
    const interval = setInterval(() => {
      try {
        if (!res.writableEnded) {
          res.write(': ping\n\n');
        } else {
          clearHeartbeat(sessionId);
        }
      } catch (error) {
        logger.error(`Heartbeat error for session ${sessionId}:`, error);
        clearHeartbeat(sessionId);
      }
    }, SSE_HEARTBEAT_INTERVAL_MS);
    heartbeatIntervals.set(sessionId, interval);
  };

  /**
   * Clears the heartbeat interval for the given session.
   */
  const clearHeartbeat = (sessionId: string): void => {
    const interval = heartbeatIntervals.get(sessionId);
    if (interval) {
      clearInterval(interval);
      heartbeatIntervals.delete(sessionId);
    }
  };

  // Health check endpoint
  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      databases: Object.keys(connections),
      activeSessions: transports.size,
    });
  });

  // SSE endpoint - establishes SSE connection
  app.get('/sse', async (req: Request, res: Response) => {
    logger.log('New SSE connection request');

    // Socket-level settings - required to keep the SSE connection alive
    const socket = req.socket;

    // Enable TCP keep-alive - prevents idle timeouts on network equipment
    socket.setKeepAlive(true, TCP_KEEP_ALIVE_INITIAL_DELAY_MS);

    // Disable the socket timeout - SSE holds long-lived connections
    socket.setTimeout(0);

    // Enable no-delay - send heartbeats immediately
    socket.setNoDelay(true);

    // Disable nginx proxy buffering (SSEServerTransport sets the other headers)
    res.setHeader('X-Accel-Buffering', 'no');

    // Additional SSE-related headers
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Cache-Control', 'no-cache, no-transform');

    const transport = new SSEServerTransport('/messages', res);
    const sessionId = transport.sessionId;
    transports.set(sessionId, transport);

    // Detect client disconnect
    req.on('close', () => {
      logger.log(`Client disconnected: ${sessionId}`);
      clearHeartbeat(sessionId);
      transports.delete(sessionId);
    });

    transport.onclose = () => {
      logger.log(`SSE connection closed: ${sessionId}`);
      clearHeartbeat(sessionId);
      transports.delete(sessionId);
    };

    transport.onerror = (error) => {
      logger.error(`SSE transport error for ${sessionId}:`, error.message);
      clearHeartbeat(sessionId);
      transports.delete(sessionId);
    };

    // One Server per session. A Server holds a single transport: sharing one across
    // sessions either routes a response to whichever client connected last (SDK
    // < 1.26, GHSA-345p-7cg4-v4c7) or refuses every client after the first
    // ("Already connected"). The database connections and pools stay shared.
    const mcpServer = createServer();
    // Start the heartbeat only after SSEServerTransport.start() has set the headers
    await mcpServer.connect(transport);
    startHeartbeat(sessionId, res);
    logger.log(`SSE connection established: ${sessionId}`);
  });

  // Messages endpoint - receives POST messages from client
  app.post('/messages', async (req: Request, res: Response) => {
    const sessionId = req.query.sessionId as string;

    if (!sessionId) {
      res.status(400).json({ error: 'Missing sessionId query parameter' });
      return;
    }

    const transport = transports.get(sessionId);
    if (!transport) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }

    await transport.handlePostMessage(req, res, req.body);
  });

  /**
   * Gracefully shuts down the server and closes all database connections.
   */
  const cleanup = async (): Promise<void> => {
    logger.log('Shutting down gracefully...');

    // Clear all heartbeat intervals
    for (const sessionId of heartbeatIntervals.keys()) {
      clearHeartbeat(sessionId);
    }

    // Close all active transports
    for (const transport of transports.values()) {
      await transport.close();
    }
    transports.clear();

    // Close all database connections
    for (const db of Object.values(connections)) {
      await db.disconnect();
    }

    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  // Start HTTP server with custom timeout settings
  const server = http.createServer(app);

  // Keep-alive: must outlast the idle timeout of any proxy or load balancer in front
  server.keepAliveTimeout = HTTP_KEEP_ALIVE_TIMEOUT_MS;
  server.headersTimeout = HTTP_HEADERS_TIMEOUT_MS;

  server.listen(PORT, () => {
    logger.log(`DB Gateway MCP Server is running on port ${PORT}`);
    logger.log(`SSE endpoint: http://localhost:${PORT}/sse`);
    logger.log(`Health check: http://localhost:${PORT}/health`);
    logger.log(`Heartbeat interval: ${SSE_HEARTBEAT_INTERVAL_MS}ms`);
    logger.log(`TCP keep-alive delay: ${TCP_KEEP_ALIVE_INITIAL_DELAY_MS}ms`);
    logger.log(`Socket timeout: disabled (SSE long-lived connection)`);
  });
}

/**
 * Main entry point - initializes databases and starts the appropriate transport.
 */
async function main(): Promise<void> {
  logger.log(`Starting DB Gateway MCP Server (transport: ${TRANSPORT_MODE})...`);

  const connections = await initDatabaseConnections();

  if (isReadOnly()) {
    logger.log(
      'READ_ONLY mode enabled: write tools are hidden and *_execute_query/*_explain_query run single read statements in a read-only transaction',
    );
  }

  if (TRANSPORT_MODE === 'sse') {
    await startSseServer(() => createMcpServer(connections), connections);
  } else if (TRANSPORT_MODE === 'stdio') {
    await startStdioServer(createMcpServer(connections), connections);
  } else {
    logger.error(`Unknown transport mode: ${TRANSPORT_MODE}. Use 'stdio' or 'sse'.`);
    process.exit(1);
  }
}

// Start the server and handle any startup errors
main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  logger.error('Server startup error:', message);
  process.exit(1);
});
