/**
 * Environment bootstrap - MUST be imported FIRST in index.ts.
 * Ensures dotenv loads before modules that read process.env (import hoisting issue).
 * @module env
 */

import dotenv from 'dotenv';
import path from 'path';

/**
 * The repo-root `.env` holds DEV/QA defaults and is a convenience only for
 * instances that are NOT explicitly configured (e.g. the `db-gateway` MCP whose
 * server `env` is empty).
 *
 * An explicitly-configured instance (e.g. the `db-gateway-prod` MCP, which sets
 * its own `DBS` + connection strings) must be self-contained and must NOT fall
 * back to these dev defaults — otherwise it would silently inherit dev
 * connections (e.g. `REDSHIFT`) for any DB type it did not set itself.
 *
 * `DBS` is the master switch every configured instance sets, so its presence
 * marks an explicitly-configured instance. When present, `.env` is skipped
 * entirely (no fallback); the instance must provide every connection it needs.
 */
if (!process.env.DBS) {
  const envPath = path.resolve(__dirname, '..', '.env');
  dotenv.config({ path: envPath, quiet: true });
}
