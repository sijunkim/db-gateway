import { Pool, QueryConfig, QueryResult } from 'pg';

/**
 * `pg` query config with `queryMode`, which the driver supports (pg 8.x reads it in
 * lib/query.js) but `@types/pg` does not declare.
 */
interface ExtendedQueryConfig extends QueryConfig {
  queryMode: 'extended';
}

/**
 * Runs one statement inside a read-only transaction on a dedicated connection, over
 * the extended query protocol. Shared by PostgreSQL and Redshift.
 *
 * @param pool - Pool to borrow the client from
 * @param sql - The statement, already checked by `checkReadOnlySql`
 * @returns The query result
 *
 * @remarks
 * Used for free-form SQL in read-only mode. Two layers beyond the lexical check:
 *
 * - **Extended protocol.** `pool.query(text)` with no parameters uses the simple
 *   query protocol, which executes every `;`-separated statement in the string. The
 *   extended protocol (Parse/Bind/Execute) accepts exactly one statement, so nothing
 *   can be appended — not a write, and not a `COMMIT` or `SET TRANSACTION READ WRITE`
 *   to escape the transaction below.
 * - **Read-only transaction.** Writes the lexical check cannot recognize — a function
 *   with side effects such as `nextval()`, or `SELECT ... INTO` reached some other
 *   way — fail with "cannot execute ... in a read-only transaction".
 *
 * The transaction and the statement must share one client; two `pool.query` calls
 * may land on different connections. The transaction is always rolled back; if that
 * fails, the client is discarded rather than returned to the pool mid-transaction.
 */
export async function runPgReadOnly(pool: Pool, sql: string): Promise<QueryResult> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN TRANSACTION READ ONLY');
    const config: ExtendedQueryConfig = { text: sql, queryMode: 'extended' };
    return await client.query(config);
  } finally {
    try {
      await client.query('ROLLBACK');
    } catch (error) {
      broken = error instanceof Error ? error : new Error(String(error));
    }
    client.release(broken);
  }
}
