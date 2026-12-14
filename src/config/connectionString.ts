/**
 * Connection String Parser Module
 *
 * This module provides utilities for parsing database connection strings from
 * environment variables and configuration files. It supports MySQL, PostgreSQL,
 * and Redis connection strings in URI format.
 *
 * @remarks
 * Supported formats:
 * - MySQL: `mysql://user:password@host:port/database?alias=name&option=value`
 * - PostgreSQL: `postgresql://user:password@host:port/database?alias=name&ssl=true`
 * - Redis: `redis://:password@host:port/database?alias=name`
 *
 * Environment variable format (semicolon-separated):
 * ```
 * MYSQL=mysql://root:pass@host1:3306/db1?alias=main;mysql://user:pass@host2:3306/db2?alias=replica
 * ```
 *
 * @module connectionString
 */

/**
 * Configuration interface for MySQL database connections.
 *
 * @remarks
 * This interface defines all required and optional properties for establishing
 * a connection to a MySQL database server. The configuration is typically
 * parsed from a connection string URI.
 *
 * @example
 * ```typescript
 * const config: MySqlConnectionConfig = {
 *   alias: 'main',
 *   host: 'localhost',
 *   port: 3306,
 *   user: 'root',
 *   password: 'secret',
 *   database: 'myapp',
 *   connectionLimit: 10,
 *   isDefault: true
 * };
 * ```
 */
export interface MySqlConnectionConfig {
  /** Unique identifier for this connection configuration */
  alias: string;

  /** Database server hostname or IP address */
  host: string;

  /** Database server port number (default: 3306) */
  port: number;

  /** Database username for authentication */
  user: string;

  /** Database password for authentication */
  password: string;

  /** Name of the database to connect to */
  database: string;

  /** Maximum number of connections in the pool (default: 10) */
  connectionLimit?: number;

  /** Connection timeout in milliseconds (default: 10000) */
  connectTimeout?: number;

  /** Idle connection timeout in milliseconds (default: 300000) */
  idleTimeout?: number;

  /** Whether this is the default connection (first connection is default if not specified) */
  isDefault?: boolean;
}

/**
 * Configuration interface for PostgreSQL database connections.
 *
 * @remarks
 * This interface defines all required and optional properties for establishing
 * a connection to a PostgreSQL database server. The configuration is typically
 * parsed from a connection string URI.
 *
 * @example
 * ```typescript
 * const config: PostgreSqlConnectionConfig = {
 *   alias: 'primary',
 *   host: 'localhost',
 *   port: 5432,
 *   user: 'postgres',
 *   password: 'secret',
 *   database: 'myapp',
 *   ssl: { rejectUnauthorized: false },
 *   connectionLimit: 10,
 *   isDefault: true
 * };
 * ```
 */
export interface PostgreSqlConnectionConfig {
  /** Unique identifier for this connection configuration */
  alias: string;

  /** Database server hostname or IP address */
  host: string;

  /** Database server port number (default: 5432) */
  port: number;

  /** Database username for authentication */
  user: string;

  /** Database password for authentication */
  password: string;

  /** Name of the database to connect to */
  database: string;

  /**
   * SSL/TLS configuration for secure connections.
   * - `false`: No SSL (default)
   * - `{ rejectUnauthorized: false }`: SSL without certificate validation
   * - `{ rejectUnauthorized: true }`: SSL with strict certificate validation
   */
  ssl?: boolean | { rejectUnauthorized: boolean };

  /** Maximum number of connections in the pool (default: 10) */
  connectionLimit?: number;

  /** Idle connection timeout in milliseconds (default: 300000) */
  idleTimeout?: number;

  /** Whether this is the default connection (first connection is default if not specified) */
  isDefault?: boolean;
}

/**
 * Configuration interface for Redis database connections.
 *
 * @remarks
 * This interface defines all required and optional properties for establishing
 * a connection to a Redis server. The configuration is typically parsed from
 * a connection string URI.
 *
 * @example
 * ```typescript
 * const config: RedisConnectionConfig = {
 *   alias: 'cache',
 *   host: 'localhost',
 *   port: 6379,
 *   password: 'secret',
 *   database: 0,
 *   idleTimeout: 300000,
 *   isDefault: true
 * };
 * ```
 */
export interface RedisConnectionConfig {
  /** Unique identifier for this connection configuration */
  alias: string;

  /** Redis server hostname or IP address */
  host: string;

  /** Redis server port number (default: 6379) */
  port: number;

  /** Optional username for Redis ACL authentication (Redis 6+; omit for legacy no-auth or password-only AUTH) */
  username?: string;

  /** Optional password for Redis authentication */
  password?: string;

  /** Enable TLS/in-transit encryption — required by ElastiCache RBAC clusters (set via `?tls=true`) */
  tls?: boolean;

  /** Redis database number (0-15, default: 0) */
  database: number;

  /** Idle connection timeout in milliseconds (default: 300000) */
  idleTimeout?: number;

  /** Whether this is the default connection (first connection is default if not specified) */
  isDefault?: boolean;
}

/**
 * Configuration interface for Elasticsearch connections.
 *
 * @remarks
 * This interface defines all required and optional properties for establishing
 * a connection to an Elasticsearch cluster. The configuration is typically
 * parsed from a connection string URI.
 *
 * @example
 * ```typescript
 * const config: ElasticsearchConnectionConfig = {
 *   alias: 'logs',
 *   url: 'https://localhost:9200',
 *   username: 'elastic',
 *   password: 'secret',
 *   idleTimeout: 300000,
 *   isDefault: true
 * };
 * ```
 */
export interface ElasticsearchConnectionConfig {
  /** Unique identifier for this connection configuration */
  alias: string;

  /** Full URL to the Elasticsearch cluster (e.g., 'https://localhost:9200') */
  url: string;

  /** Optional username for authentication */
  username?: string;

  /** Optional password for authentication */
  password?: string;

  /** Idle connection timeout in milliseconds (default: 300000) */
  idleTimeout?: number;

  /** Whether this is the default connection (first connection is default if not specified) */
  isDefault?: boolean;
}

/**
 * Configuration interface for Redshift connections.
 *
 * @remarks
 * This interface defines all required and optional properties for establishing
 * a connection to an Amazon Redshift cluster. The configuration is typically
 * parsed from a connection string URI.
 *
 * @example
 * ```typescript
 * const config: RedshiftConnectionConfig = {
 *   alias: 'analytics',
 *   host: 'cluster.region.redshift.amazonaws.com',
 *   port: 5439,
 *   user: 'admin',
 *   password: 'secret',
 *   database: 'dev',
 *   ssl: { rejectUnauthorized: false },
 *   isDefault: true
 * };
 * ```
 */
export interface RedshiftConnectionConfig {
  /** Unique identifier for this connection configuration */
  alias: string;

  /** Redshift cluster hostname */
  host: string;

  /** Redshift cluster port number (default: 5439) */
  port: number;

  /** Database username for authentication */
  user: string;

  /** Database password for authentication */
  password: string;

  /** Name of the database to connect to */
  database: string;

  /**
   * SSL/TLS configuration for secure connections.
   * - `false`: No SSL
   * - `{ rejectUnauthorized: false }`: SSL without certificate validation (default)
   * - `{ rejectUnauthorized: true }`: SSL with strict certificate validation
   */
  ssl?: boolean | { rejectUnauthorized: boolean };

  /** Maximum number of connections in the pool (default: 5) */
  maxConnections?: number;

  /** Idle connection timeout in milliseconds (default: 300000) */
  idleTimeout?: number;

  /** Connection timeout in milliseconds (default: 30000) */
  connectionTimeout?: number;

  /** Whether this is the default connection (first connection is default if not specified) */
  isDefault?: boolean;
}

/**
 * Configuration interface for Kafka connections.
 *
 * @remarks
 * This interface defines all required and optional properties for establishing
 * a connection to a Kafka cluster. The configuration is typically parsed from
 * a connection string URI.
 *
 * @example
 * ```typescript
 * const config: KafkaConnectionConfig = {
 *   alias: 'events',
 *   brokers: ['broker1:9092', 'broker2:9092'],
 *   clientId: 'db-gateway',
 *   sasl: { mechanism: 'plain', username: 'user', password: 'pass' },
 *   ssl: true,
 *   isDefault: true
 * };
 * ```
 */
export interface KafkaConnectionConfig {
  /** Unique identifier for this connection configuration */
  alias: string;

  /** List of Kafka broker addresses (host:port) */
  brokers: string[];

  /** Client identifier for this connection (default: 'db-gateway') */
  clientId?: string;

  /**
   * SASL authentication configuration.
   * Required when connecting to secured Kafka clusters.
   */
  sasl?: {
    mechanism: 'plain' | 'scram-sha-256' | 'scram-sha-512';
    username: string;
    password: string;
  };

  /** Enable SSL/TLS encryption (default: true when SASL is configured) */
  ssl?: boolean;

  /** Idle connection timeout in milliseconds (default: 300000) */
  idleTimeout?: number;

  /** Whether this is the default connection (first connection is default if not specified) */
  isDefault?: boolean;
}

/**
 * Union type representing any supported database connection configuration.
 *
 * @remarks
 * This type is used internally for generic connection parsing operations.
 */
type ConnectionConfig =
  | MySqlConnectionConfig
  | PostgreSqlConnectionConfig
  | RedisConnectionConfig
  | ElasticsearchConnectionConfig
  | RedshiftConnectionConfig
  | KafkaConnectionConfig;

/**
 * Parses URL query parameters into a key-value record.
 *
 * @param queryString - The query string portion of a URL (without the leading '?')
 * @returns A record mapping parameter names to their decoded values
 *
 * @remarks
 * This function handles URL decoding of both keys and values. Empty values
 * are converted to empty strings. Invalid or malformed parameters are skipped.
 *
 * @example
 * ```typescript
 * const params = parseQueryParams('alias=main&ssl=true&timeout=5000');
 * // Returns: { alias: 'main', ssl: 'true', timeout: '5000' }
 * ```
 *
 * @internal
 */
function parseQueryParams(queryString: string): Record<string, string> {
  const params: Record<string, string> = {};
  if (!queryString) {
    return params;
  }

  const pairs = queryString.split('&');
  for (const pair of pairs) {
    // Split on the first '=' only: a base64-style password such as `abc==` was cut to `abc`.
    const eq = pair.indexOf('=');
    const key = eq === -1 ? pair : pair.slice(0, eq);
    const value = eq === -1 ? '' : pair.slice(eq + 1);
    if (key) {
      params[decodeURIComponent(key)] = decodeURIComponent(value);
    }
  }
  return params;
}

/**
 * Parses a MySQL connection string into a structured configuration object.
 *
 * @param connectionString - MySQL connection URI in one of the following formats:
 *   - Standard: `mysql://user:password@host:port/database?alias=name&options...`
 *   - JDBC: `jdbc:mysql://host:port/database?alias=name&user=xxx&password=xxx&options...`
 * @returns A MySQL configuration object with all connection parameters
 *
 * @throws {Error} If the protocol is not 'mysql:' or 'jdbc:mysql:', or if the required 'alias' parameter is missing
 *
 * @remarks
 * The function provides sensible defaults for optional parameters:
 * - host: 'localhost'
 * - port: 3306
 * - user: 'root'
 * - database: 'test'
 * - connectionLimit: 10
 * - connectTimeout: 10000ms
 * - idleTimeout: 300000ms (5 minutes)
 *
 * JDBC Format Support:
 * - The `jdbc:` prefix is automatically stripped
 * - User/password can be provided in query parameters (`user=xxx&password=xxx`)
 * - URL userinfo takes precedence over query parameters
 *
 * @example
 * ```typescript
 * // Standard format
 * const config = parseMySqlConnectionString(
 *   'mysql://admin:secret@db.example.com:3306/myapp?alias=main&connectionLimit=20'
 * );
 *
 * // JDBC format
 * const jdbcConfig = parseMySqlConnectionString(
 *   'jdbc:mysql://db.example.com:3306/myapp?alias=main&user=admin&password=secret'
 * );
 * ```
 */
export function parseMySqlConnectionString(
  connectionString: string,
): MySqlConnectionConfig {
  // Handle JDBC connection string format by stripping 'jdbc:' prefix
  let normalizedConnectionString = connectionString;
  if (connectionString.startsWith('jdbc:mysql://')) {
    normalizedConnectionString = connectionString.replace('jdbc:', '');
  }

  const url = new URL(normalizedConnectionString);

  if (url.protocol !== 'mysql:') {
    throw new Error(
      `Invalid MySQL connection string protocol: ${url.protocol}`,
    );
  }

  const params = parseQueryParams(url.search.slice(1));
  const alias = params.alias;

  if (!alias) {
    throw new Error("MySQL connection string must include 'alias' parameter");
  }

  // Support JDBC-style user/password in query parameters (URL userinfo takes precedence).
  // URL userinfo is percent-encoded; query parameters were already decoded by
  // parseQueryParams, so decoding them again turned `%25` into an URIError.
  const user = url.username ? decodeURIComponent(url.username) : params.user || 'root';
  const password = url.password ? decodeURIComponent(url.password) : params.password || '';

  return {
    alias,
    host: url.hostname || 'localhost',
    port: parseInt(url.port || '3306', 10),
    user,
    password,
    database: url.pathname.slice(1) || 'test',
    connectionLimit: params.connectionLimit
      ? parseInt(params.connectionLimit, 10)
      : 10,
    connectTimeout: params.connectTimeout
      ? parseInt(params.connectTimeout, 10)
      : 10000,
    idleTimeout: params.idleTimeout ? parseInt(params.idleTimeout, 10) : 300000,
    isDefault: params.default === 'true',
  };
}

/**
 * Parses a PostgreSQL connection string into a structured configuration object.
 *
 * @param connectionString - PostgreSQL connection URI in the format:
 *   `postgresql://user:password@host:port/database?alias=name&ssl=true`
 * @returns A PostgreSQL configuration object with all connection parameters
 *
 * @throws {Error} If the protocol is not 'postgresql:' or 'postgres:', or if the required 'alias' parameter is missing
 *
 * @remarks
 * The function provides sensible defaults for optional parameters:
 * - host: 'localhost'
 * - port: 5432
 * - user: 'postgres'
 * - database: 'postgres'
 * - connectionLimit: 10
 * - idleTimeout: 300000ms (5 minutes)
 *
 * SSL Configuration:
 * - `ssl=true`: Enables SSL with `{ rejectUnauthorized: false }`
 * - `ssl=strict`: Enables SSL with `{ rejectUnauthorized: true }`
 * - No ssl parameter: SSL disabled (default)
 *
 * @example
 * ```typescript
 * const config = parsePostgreSqlConnectionString(
 *   'postgresql://admin:secret@db.example.com:5432/myapp?alias=primary&ssl=strict'
 * );
 * // Returns: { alias: 'primary', host: 'db.example.com', port: 5432, ssl: { rejectUnauthorized: true }, ... }
 * ```
 */
export function parsePostgreSqlConnectionString(
  connectionString: string,
): PostgreSqlConnectionConfig {
  const url = new URL(connectionString);

  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    throw new Error(
      `Invalid PostgreSQL connection string protocol: ${url.protocol}`,
    );
  }

  const params = parseQueryParams(url.search.slice(1));
  const alias = params.alias;

  if (!alias) {
    throw new Error(
      "PostgreSQL connection string must include 'alias' parameter",
    );
  }

  const sslParam = params.ssl;
  let ssl: boolean | { rejectUnauthorized: boolean } = false;
  if (sslParam === 'true') {
    ssl = { rejectUnauthorized: false };
  } else if (sslParam === 'strict') {
    ssl = { rejectUnauthorized: true };
  }

  return {
    alias,
    host: url.hostname || 'localhost',
    port: parseInt(url.port || '5432', 10),
    user: decodeURIComponent(url.username || 'postgres'),
    password: decodeURIComponent(url.password || ''),
    database: url.pathname.slice(1) || 'postgres',
    ssl,
    connectionLimit: params.connectionLimit
      ? parseInt(params.connectionLimit, 10)
      : 10,
    idleTimeout: params.idleTimeout ? parseInt(params.idleTimeout, 10) : 300000,
    isDefault: params.default === 'true',
  };
}

/**
 * Parses a Redis connection string into a structured configuration object.
 *
 * @param connectionString - Redis connection URI in one of the following formats:
 *   - Standard: `redis://:password@host:port/database?alias=name`
 *   - JDBC: `jdbc:redis://host:port/database?alias=name&password=xxx`
 * @returns A Redis configuration object with all connection parameters
 *
 * @throws {Error} If the protocol is not 'redis:' or 'jdbc:redis:', or if the required 'alias' parameter is missing
 *
 * @remarks
 * The function provides sensible defaults for optional parameters:
 * - host: 'localhost'
 * - port: 6379
 * - database: 0
 * - idleTimeout: 300000ms (5 minutes)
 *
 * Redis password is optional. If provided, it should be in the password field
 * of the URI (note the colon before the password: `redis://:password@...`).
 *
 * JDBC Format Support:
 * - The `jdbc:` prefix is automatically stripped
 * - Password can be provided in query parameters (`password=xxx`)
 * - URL password takes precedence over query parameters
 *
 * @example
 * ```typescript
 * // Standard format
 * const config = parseRedisConnectionString(
 *   'redis://:mysecret@cache.example.com:6379/0?alias=session'
 * );
 *
 * // JDBC format
 * const jdbcConfig = parseRedisConnectionString(
 *   'jdbc:redis://cache.example.com:6379/0?alias=session&password=mysecret'
 * );
 * ```
 */
export function parseRedisConnectionString(
  connectionString: string,
): RedisConnectionConfig {
  // Handle JDBC connection string format by stripping 'jdbc:' prefix
  let normalizedConnectionString = connectionString;
  if (connectionString.startsWith('jdbc:redis://')) {
    normalizedConnectionString = connectionString.replace('jdbc:', '');
  }

  const url = new URL(normalizedConnectionString);

  if (url.protocol !== 'redis:') {
    throw new Error(
      `Invalid Redis connection string protocol: ${url.protocol}`,
    );
  }

  const params = parseQueryParams(url.search.slice(1));
  const alias = params.alias;

  if (!alias) {
    throw new Error("Redis connection string must include 'alias' parameter");
  }

  // Support JDBC-style credentials in query parameters (URL userinfo takes precedence).
  // URL.username/password are returned percent-encoded by the URL parser, so decode once here.
  // Query parameters are already decoded by parseQueryParams; decoding them again
  // turned `%25` into an URIError or `%2541` into `A`.
  const username = (url.username ? decodeURIComponent(url.username) : params.username) || '';
  const password = (url.password ? decodeURIComponent(url.password) : params.password) || '';

  return {
    alias,
    host: url.hostname || 'localhost',
    port: parseInt(url.port || '6379', 10),
    username: username || undefined,
    password: password || undefined,
    tls: params.tls === 'true' ? true : undefined,
    database: parseInt(url.pathname.slice(1) || '0', 10),
    idleTimeout: params.idleTimeout ? parseInt(params.idleTimeout, 10) : 300000,
    isDefault: params.default === 'true',
  };
}

/**
 * Parses an Elasticsearch connection string into a structured configuration object.
 *
 * @param connectionString - Elasticsearch connection URI in the format:
 *   `elasticsearch://user:password@host:port?alias=name`
 *   or `https://user:password@host:port?alias=name`
 * @returns An Elasticsearch configuration object with all connection parameters
 *
 * @throws {Error} If the required 'alias' parameter is missing
 *
 * @remarks
 * The function provides sensible defaults for optional parameters:
 * - host: 'localhost'
 * - port: 9200
 * - protocol: 'https' (if not specified)
 * - idleTimeout: 300000ms (5 minutes)
 *
 * @example
 * ```typescript
 * const config = parseElasticsearchConnectionString(
 *   'elasticsearch://elastic:secret@es.example.com:9200?alias=logs'
 * );
 * // Returns: { alias: 'logs', url: 'https://es.example.com:9200', username: 'elastic', ... }
 * ```
 */
export function parseElasticsearchConnectionString(
  connectionString: string,
): ElasticsearchConnectionConfig {
  const url = new URL(connectionString);

  const params = parseQueryParams(url.search.slice(1));
  const alias = params.alias;

  if (!alias) {
    throw new Error("Elasticsearch connection string must include 'alias' parameter");
  }

  // Build the URL without credentials
  const protocol = url.protocol === 'elasticsearch:' ? 'https:' : url.protocol;
  const host = url.hostname || 'localhost';
  const port = url.port || '9200';
  const baseUrl = `${protocol}//${host}:${port}`;

  return {
    alias,
    url: baseUrl,
    username: decodeURIComponent(url.username || '') || undefined,
    password: decodeURIComponent(url.password || '') || undefined,
    idleTimeout: params.idleTimeout ? parseInt(params.idleTimeout, 10) : 300000,
    isDefault: params.default === 'true',
  };
}

/**
 * Parses a Redshift connection string into a structured configuration object.
 *
 * @param connectionString - Redshift connection URI in the format:
 *   `redshift://user:password@host:port/database?alias=name&ssl=true`
 * @returns A Redshift configuration object with all connection parameters
 *
 * @throws {Error} If the protocol is not 'redshift:' or if the required 'alias' parameter is missing
 *
 * @remarks
 * The function provides sensible defaults for optional parameters:
 * - host: 'localhost'
 * - port: 5439
 * - user: 'admin'
 * - database: 'dev'
 * - maxConnections: 5
 * - idleTimeout: 300000ms (5 minutes)
 * - connectionTimeout: 30000ms
 * - ssl: { rejectUnauthorized: false } (default)
 *
 * SSL Configuration:
 * - `ssl=true`: Enables SSL with `{ rejectUnauthorized: false }`
 * - `ssl=strict`: Enables SSL with `{ rejectUnauthorized: true }`
 * - `ssl=false`: Disables SSL
 * - No ssl parameter: SSL enabled with `{ rejectUnauthorized: false }` (default)
 *
 * @example
 * ```typescript
 * const config = parseRedshiftConnectionString(
 *   'redshift://admin:secret@cluster.region.redshift.amazonaws.com:5439/analytics?alias=main'
 * );
 * // Returns: { alias: 'main', host: 'cluster.region.redshift.amazonaws.com', port: 5439, ... }
 * ```
 */
export function parseRedshiftConnectionString(
  connectionString: string,
): RedshiftConnectionConfig {
  const url = new URL(connectionString);

  if (url.protocol !== 'redshift:') {
    throw new Error(
      `Invalid Redshift connection string protocol: ${url.protocol}`,
    );
  }

  const params = parseQueryParams(url.search.slice(1));
  const alias = params.alias;

  if (!alias) {
    throw new Error("Redshift connection string must include 'alias' parameter");
  }

  // SSL configuration - default to enabled with rejectUnauthorized: false
  const sslParam = params.ssl;
  let ssl: boolean | { rejectUnauthorized: boolean } = { rejectUnauthorized: false };
  if (sslParam === 'false') {
    ssl = false;
  } else if (sslParam === 'strict') {
    ssl = { rejectUnauthorized: true };
  }

  return {
    alias,
    host: url.hostname || 'localhost',
    port: parseInt(url.port || '5439', 10),
    user: decodeURIComponent(url.username || 'admin'),
    password: decodeURIComponent(url.password || ''),
    database: url.pathname.slice(1) || 'dev',
    ssl,
    maxConnections: params.maxConnections ? parseInt(params.maxConnections, 10) : 5,
    idleTimeout: params.idleTimeout ? parseInt(params.idleTimeout, 10) : 300000,
    connectionTimeout: params.connectionTimeout ? parseInt(params.connectionTimeout, 10) : 30000,
    isDefault: params.default === 'true',
  };
}

/**
 * Parses a Kafka connection string into a structured configuration object.
 *
 * @param connectionString - Kafka connection URI in the format:
 *   `kafka://user:password@broker1:port,broker2:port?alias=name&mechanism=plain`
 * @returns A Kafka configuration object with all connection parameters
 *
 * @throws {Error} If the protocol is not 'kafka:' or if the required 'alias' parameter is missing
 *
 * @remarks
 * The function provides sensible defaults for optional parameters:
 * - brokers: ['localhost:9092']
 * - clientId: 'db-gateway'
 * - idleTimeout: 300000ms (5 minutes)
 * - ssl: true (when SASL is configured)
 *
 * Multiple brokers can be specified by comma-separating them in the host portion:
 * `kafka://user:pass@broker1:9092,broker2:9092,broker3:9092?alias=main`
 *
 * SASL Configuration:
 * - If username and password are provided, SASL is automatically configured
 * - mechanism parameter: 'plain' (default), 'scram-sha-256', or 'scram-sha-512'
 *
 * @example
 * ```typescript
 * const config = parseKafkaConnectionString(
 *   'kafka://user:pass@broker1:9092,broker2:9092?alias=events&mechanism=scram-sha-256'
 * );
 * // Returns: { alias: 'events', brokers: ['broker1:9092', 'broker2:9092'], sasl: {...}, ... }
 * ```
 */
export function parseKafkaConnectionString(
  connectionString: string,
): KafkaConnectionConfig {
  // URL class doesn't handle commas in host part, so we parse manually
  if (!connectionString.startsWith('kafka://')) {
    throw new Error(
      `Invalid Kafka connection string protocol: expected 'kafka://'`,
    );
  }

  // Remove protocol
  let remaining = connectionString.slice('kafka://'.length);

  // Extract query string
  let queryString = '';
  const queryIndex = remaining.indexOf('?');
  if (queryIndex !== -1) {
    queryString = remaining.slice(queryIndex + 1);
    remaining = remaining.slice(0, queryIndex);
  }

  const params = parseQueryParams(queryString);
  const alias = params.alias;

  if (!alias) {
    throw new Error("Kafka connection string must include 'alias' parameter");
  }

  // Extract credentials if present (user:pass@)
  let username = '';
  let password = '';
  // The last '@': brokers never contain one, but a password may, and splitting on the
  // first put the rest of the password into the broker list (and list_connections).
  const atIndex = remaining.lastIndexOf('@');
  if (atIndex !== -1) {
    const credPart = remaining.slice(0, atIndex);
    remaining = remaining.slice(atIndex + 1);

    const colonIndex = credPart.indexOf(':');
    if (colonIndex !== -1) {
      username = decodeURIComponent(credPart.slice(0, colonIndex));
      password = decodeURIComponent(credPart.slice(colonIndex + 1));
    } else {
      username = decodeURIComponent(credPart);
    }
  }

  // Remaining is the brokers list (comma-separated)
  const brokers = remaining
    .split(',')
    .map((b) => b.trim())
    .filter(Boolean);

  if (brokers.length === 0) {
    brokers.push('localhost:9092');
  }

  // Build configuration
  const config: KafkaConnectionConfig = {
    alias,
    brokers,
    clientId: params.clientId || 'db-gateway',
    idleTimeout: params.idleTimeout ? parseInt(params.idleTimeout, 10) : 300000,
    isDefault: params.default === 'true',
  };

  // SASL configuration if credentials are provided
  if (username && password) {
    const mechanism = (params.mechanism || 'plain') as 'plain' | 'scram-sha-256' | 'scram-sha-512';
    config.sasl = { mechanism, username, password };

    // SSL is typically required with SASL
    config.ssl = params.ssl !== 'false';
  } else {
    config.ssl = params.ssl === 'true';
  }

  return config;
}

/**
 * Parses multiple connection strings from an environment variable.
 *
 * @param envValue - Environment variable value containing semicolon-separated connection strings
 * @param parser - Parser function to convert each connection string into a configuration object
 * @returns Array of parsed connection configuration objects
 *
 * @typeParam T - Type of connection configuration (must extend ConnectionConfig)
 *
 * @remarks
 * Connection strings must be separated by semicolons (';'), which is a safer
 * delimiter that won't conflict with URL components or query parameters.
 *
 * Automatic default selection:
 * - If no connection has `default=true` in its query parameters, the first
 *   connection in the list is automatically marked as the default
 * - If the environment variable is empty or undefined, returns an empty array
 *
 * @example
 * ```typescript
 * // Environment variable: MYSQL=mysql://user:pass@host1:3306/db1?alias=main;mysql://user:pass@host2:3306/db2?alias=replica
 * const configs = parseConnectionStrings(
 *   process.env.MYSQL,
 *   parseMySqlConnectionString
 * );
 * // Returns: [
 * //   { alias: 'main', host: 'host1', isDefault: true, ... },
 * //   { alias: 'replica', host: 'host2', isDefault: false, ... }
 * // ]
 * ```
 */
export function parseConnectionStrings<T extends ConnectionConfig>(
  envValue: string | undefined,
  parser: (connectionString: string) => T,
): T[] {
  if (!envValue) {
    return [];
  }

  const trimmed = envValue.trim();
  if (!trimmed) {
    return [];
  }

  // Split by semicolon - safer delimiter that won't conflict with URL components
  const connectionStrings = trimmed
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  const configs = connectionStrings.map(parser);

  // If no default is set, mark the first one as default
  const hasDefault = configs.some((c) => c.isDefault);
  if (!hasDefault && configs.length > 0) {
    configs[0].isDefault = true;
  }

  return configs;
}

/**
 * Retrieves and parses MySQL connection configurations from the MYSQL environment variable.
 *
 * @returns Array of MySQL connection configurations
 *
 * @remarks
 * This function reads the `MYSQL` environment variable, which should contain
 * one or more semicolon-separated MySQL connection strings.
 *
 * @example
 * ```typescript
 * // With MYSQL=mysql://root:pass@localhost:3306/mydb?alias=local
 * const connections = getMySqlConnections();
 * // Returns: [{ alias: 'local', host: 'localhost', port: 3306, ... }]
 * ```
 *
 * @see {@link parseMySqlConnectionString} for connection string format
 * @see {@link parseConnectionStrings} for parsing multiple connections
 */
export function getMySqlConnections(): MySqlConnectionConfig[] {
  return parseConnectionStrings(process.env.MYSQL, parseMySqlConnectionString);
}

/**
 * Retrieves and parses PostgreSQL connection configurations from the POSTGRESQL environment variable.
 *
 * @returns Array of PostgreSQL connection configurations
 *
 * @remarks
 * This function reads the `POSTGRESQL` environment variable, which should contain
 * one or more semicolon-separated PostgreSQL connection strings.
 *
 * @example
 * ```typescript
 * // With POSTGRESQL=postgresql://admin:pass@localhost:5432/mydb?alias=local&ssl=true
 * const connections = getPostgreSqlConnections();
 * // Returns: [{ alias: 'local', host: 'localhost', port: 5432, ssl: { rejectUnauthorized: false }, ... }]
 * ```
 *
 * @see {@link parsePostgreSqlConnectionString} for connection string format
 * @see {@link parseConnectionStrings} for parsing multiple connections
 */
export function getPostgreSqlConnections(): PostgreSqlConnectionConfig[] {
  return parseConnectionStrings(
    process.env.POSTGRESQL,
    parsePostgreSqlConnectionString,
  );
}

/**
 * Retrieves and parses Redis connection configurations from the REDIS environment variable.
 *
 * @returns Array of Redis connection configurations
 *
 * @remarks
 * This function reads the `REDIS` environment variable, which should contain
 * one or more semicolon-separated Redis connection strings.
 *
 * @example
 * ```typescript
 * // With REDIS=redis://:password@localhost:6379/0?alias=cache
 * const connections = getRedisConnections();
 * // Returns: [{ alias: 'cache', host: 'localhost', port: 6379, database: 0, ... }]
 * ```
 *
 * @see {@link parseRedisConnectionString} for connection string format
 * @see {@link parseConnectionStrings} for parsing multiple connections
 */
export function getRedisConnections(): RedisConnectionConfig[] {
  return parseConnectionStrings(process.env.REDIS, parseRedisConnectionString);
}

/**
 * Retrieves and parses Elasticsearch connection configurations from the ELASTICSEARCH environment variable.
 *
 * @returns Array of Elasticsearch connection configurations
 *
 * @remarks
 * This function reads the `ELASTICSEARCH` environment variable, which should contain
 * one or more semicolon-separated Elasticsearch connection strings.
 *
 * @example
 * ```typescript
 * // With ELASTICSEARCH=elasticsearch://elastic:pass@localhost:9200?alias=logs
 * const connections = getElasticsearchConnections();
 * // Returns: [{ alias: 'logs', url: 'https://localhost:9200', ... }]
 * ```
 *
 * @see {@link parseElasticsearchConnectionString} for connection string format
 * @see {@link parseConnectionStrings} for parsing multiple connections
 */
export function getElasticsearchConnections(): ElasticsearchConnectionConfig[] {
  return parseConnectionStrings(process.env.ELASTICSEARCH, parseElasticsearchConnectionString);
}

/**
 * Retrieves and parses Redshift connection configurations from the REDSHIFT environment variable.
 *
 * @returns Array of Redshift connection configurations
 *
 * @remarks
 * This function reads the `REDSHIFT` environment variable, which should contain
 * one or more semicolon-separated Redshift connection strings.
 *
 * @example
 * ```typescript
 * // With REDSHIFT=redshift://admin:pass@cluster.region.redshift.amazonaws.com:5439/dev?alias=analytics
 * const connections = getRedshiftConnections();
 * // Returns: [{ alias: 'analytics', host: 'cluster.region.redshift.amazonaws.com', ... }]
 * ```
 *
 * @see {@link parseRedshiftConnectionString} for connection string format
 * @see {@link parseConnectionStrings} for parsing multiple connections
 */
export function getRedshiftConnections(): RedshiftConnectionConfig[] {
  return parseConnectionStrings(process.env.REDSHIFT, parseRedshiftConnectionString);
}

/**
 * Retrieves and parses Kafka connection configurations from the KAFKA environment variable.
 *
 * @returns Array of Kafka connection configurations
 *
 * @remarks
 * This function reads the `KAFKA` environment variable, which should contain
 * one or more semicolon-separated Kafka connection strings.
 *
 * @example
 * ```typescript
 * // With KAFKA=kafka://user:pass@broker1:9092,broker2:9092?alias=events
 * const connections = getKafkaConnections();
 * // Returns: [{ alias: 'events', brokers: ['broker1:9092', 'broker2:9092'], ... }]
 * ```
 *
 * @see {@link parseKafkaConnectionString} for connection string format
 * @see {@link parseConnectionStrings} for parsing multiple connections
 */
export function getKafkaConnections(): KafkaConnectionConfig[] {
  return parseConnectionStrings(process.env.KAFKA, parseKafkaConnectionString);
}
