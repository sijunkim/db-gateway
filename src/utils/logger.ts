function getKstTimestamp(): string {
  // KST = UTC+9
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const y = kst.getUTCFullYear();
  const m = String(kst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(kst.getUTCDate()).padStart(2, '0');
  const h = String(kst.getUTCHours()).padStart(2, '0');
  const min = String(kst.getUTCMinutes()).padStart(2, '0');
  const s = String(kst.getUTCSeconds()).padStart(2, '0');
  return `${y}-${m}-${d} ${h}:${min}:${s}`;
}

/** Inserts a line break and indentation before SQL keywords. */
const SQL_BREAK_KEYWORDS = /\b(SELECT|FROM|INNER JOIN|LEFT JOIN|RIGHT JOIN|CROSS JOIN|JOIN|WHERE|AND|OR|GROUP BY|ORDER BY|HAVING|LIMIT|OFFSET|UNION|INSERT INTO|VALUES|UPDATE|SET|DELETE FROM|ON|CASE|WHEN|THEN|ELSE|END)\b/gi;

function formatSql(sql: string): string {
  // Already contains newlines (a user-formatted query) - only apply indentation
  if (sql.includes('\n')) {
    return sql
      .split('\n')
      .map((line) => `    ${line}`)
      .join('\n');
  }

  // Single-line query - break on keywords
  const formatted = sql
    .replace(/\s+/g, ' ')
    .trim()
    .replace(SQL_BREAK_KEYWORDS, '\n$1')
    .trim()
    .split('\n')
    .map((line, i) => {
      const trimmed = line.trim();
      // AND, OR, ON get one extra level of indentation
      if (/^(AND|OR|ON)\b/i.test(trimmed)) {
        return `        ${trimmed}`;
      }
      // The leading line (SELECT, DELETE, etc.) uses the base indentation
      return `    ${trimmed}`;
    })
    .join('\n');

  return formatted;
}

/** Determines whether the given key holds a SQL query. */
function isSqlKey(key: string): boolean {
  return key === 'query' || key.endsWith('_query') || key.endsWith('Query');
}

/** Argument names whose values are credentials and are never written to the log. */
const SECRET_KEY = /pass(word)?|secret|token|credential|api_?key|private_?key/i;

/**
 * Credentials that appear inside SQL text: `IDENTIFIED BY '...'`, `PASSWORD '...'`,
 * `ACCESS_KEY_ID '...'`, `SECRET_ACCESS_KEY '...'`, `SESSION_TOKEN '...'`,
 * `CREDENTIALS '...'`.
 */
const SQL_SECRET = /\b(IDENTIFIED\s+(?:WITH\s+\S+\s+)?BY|PASSWORD|ACCESS_KEY_ID|SECRET_ACCESS_KEY|SESSION_TOKEN|CREDENTIALS)(\s*=?\s*)'(?:[^']|'')*'/gi;

/**
 * Masks credentials before tool arguments reach stderr.
 *
 * @param text - A SQL string
 * @returns The string with quoted credentials replaced by `'***'`
 *
 * @remarks
 * Tool arguments are logged in full, and in stdio mode stderr ends up in the MCP
 * client's log file. `CREATE USER ... IDENTIFIED BY 'pw'` or a COPY with
 * `CREDENTIALS '...'` would otherwise sit there in plain text.
 */
export function maskSqlSecrets(text: string): string {
  return text.replace(SQL_SECRET, (_m, keyword: string, sep: string) => `${keyword}${sep}'***'`);
}

/**
 * Formats tool arguments for line-by-line display.
 * Query values are wrapped on SQL keywords to improve readability.
 * Credential-named arguments and credentials inside SQL are masked.
 */
export function formatToolArgs(args: Record<string, unknown>): string {
  const entries = Object.entries(args);
  if (entries.length === 0) return '';

  const lines = entries.map(([key, value]) => {
    if (SECRET_KEY.test(key)) {
      return `  ${key}: ***`;
    }
    const strValue = maskSqlSecrets(typeof value === 'string' ? value : JSON.stringify(value));

    if (isSqlKey(key) && typeof value === 'string') {
      return `  ${key}:\n${formatSql(strValue)}`;
    }
    return `  ${key}: ${strValue}`;
  });
  return '\n' + lines.join('\n');
}

export const logger = {
  log: (message: string, ...args: unknown[]) =>
    console.error(`[${getKstTimestamp()}] ${message}`, ...args),
  error: (message: string, ...args: unknown[]) =>
    console.error(`[${getKstTimestamp()}] ${message}`, ...args),

  /** Logs the start of a tool call (name + arguments). */
  toolCall: (toolName: string, args: Record<string, unknown>) => {
    const formatted = formatToolArgs(args);
    console.error(`[${getKstTimestamp()}] ▶ ${toolName}${formatted}`);
  },

  /** Logs the completion of a tool call (elapsed time). */
  toolResult: (toolName: string, durationMs: number, isError: boolean) => {
    const status = isError ? '✘ FAIL' : '✔ OK';
    console.error(`[${getKstTimestamp()}] ${status} ${toolName} (${durationMs}ms)`);
  },
};
