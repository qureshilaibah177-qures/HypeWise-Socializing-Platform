/**
 * Converts the Prisma-style SQL Server URL in DATABASE_URL into the configuration object that
 * @prisma/adapter-mssql expects. One variable then drives both the Prisma CLI (migrate) and the
 * running server, so they cannot drift apart.
 *
 *   sqlserver://HOST[\INSTANCE][:PORT];database=DB;user=USER;password=PASSWORD;encrypt=true;trustServerCertificate=true
 *
 * Values containing ; = : \ / [ ] { } must be wrapped in braces: password={Pa;ss=word}
 * Error messages name the offending setting but never include a value, so a password cannot leak into logs.
 */

export interface SqlServerConnectionConfig {
  server: string;
  port?: number;
  database: string;
  user: string;
  password: string;
  connectionTimeout: number;
  pool: { max: number; min: number; idleTimeoutMillis: number };
  options: { encrypt: boolean; trustServerCertificate: boolean; instanceName?: string };
}

const PREFIX = /^sqlserver:\/\//i;
const DEFAULT_CONNECT_TIMEOUT_SECONDS = 15;

/** Splits on ";" but not inside {...}. Braces only open directly after "key=". */
function splitSegments(input: string): string[] {
  const segments: string[] = [];
  let current = '';
  let inBraces = false;

  for (let index = 0; index < input.length; index += 1) {
    const char = input[index]!;
    if (inBraces) {
      if (char === '}' && input[index + 1] === '}') {
        current += '}}';
        index += 1;
        continue;
      }
      if (char === '}') inBraces = false;
      current += char;
      continue;
    }
    if (char === '{' && current.endsWith('=')) {
      inBraces = true;
      current += char;
      continue;
    }
    if (char === ';') {
      segments.push(current);
      current = '';
      continue;
    }
    current += char;
  }

  if (inBraces) throw new Error('DATABASE_URL has a value with an unclosed "{".');
  if (current.length > 0) segments.push(current);
  return segments;
}

function unwrapValue(raw: string): string {
  const value = raw.trim();
  if (value.length >= 2 && value.startsWith('{') && value.endsWith('}')) {
    return value.slice(1, -1).replace(/\}\}/g, '}');
  }
  return value;
}

function normalizeKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s_]/g, '');
}

function parseBoolean(setting: string, value: string): boolean {
  const lower = value.toLowerCase();
  if (lower === 'true') return true;
  if (lower === 'false') return false;
  throw new Error(`DATABASE_URL setting "${setting}" must be true or false.`);
}

function parseHost(hostPart: string): { server: string; port?: number; instanceName?: string } {
  let rest = hostPart.trim();
  let port: number | undefined;

  const portMatch = /:(\d{1,5})$/.exec(rest);
  if (portMatch) {
    port = Number(portMatch[1]);
    rest = rest.slice(0, portMatch.index);
    if (port < 1 || port > 65_535) throw new Error('DATABASE_URL has a port outside 1-65535.');
  }

  const slash = rest.indexOf('\\');
  const server = slash === -1 ? rest : rest.slice(0, slash);
  const instanceName = slash === -1 ? undefined : rest.slice(slash + 1);

  if (!server) throw new Error('DATABASE_URL must include a server name, e.g. sqlserver://localhost:1433;...');
  if (instanceName !== undefined && instanceName === '') throw new Error('DATABASE_URL has an empty instance name after "\\".');
  if (port !== undefined && instanceName !== undefined) {
    throw new Error('DATABASE_URL cannot specify both a port and a named instance; use one or the other.');
  }

  return { server, ...(port !== undefined ? { port } : {}), ...(instanceName !== undefined ? { instanceName } : {}) };
}

export function parseSqlServerUrl(url: string): SqlServerConnectionConfig {
  const trimmed = url.trim();
  if (!PREFIX.test(trimmed)) throw new Error('DATABASE_URL must start with "sqlserver://".');

  const segments = splitSegments(trimmed.replace(PREFIX, ''));
  const host = parseHost(segments.shift() ?? '');

  const settings = new Map<string, string>();
  for (const segment of segments) {
    if (segment.trim() === '') continue;
    const equals = segment.indexOf('=');
    if (equals <= 0) throw new Error('DATABASE_URL contains a setting that is not in key=value form.');
    settings.set(normalizeKey(segment.slice(0, equals)), unwrapValue(segment.slice(equals + 1)));
  }

  const pick = (...keys: string[]): string | undefined => {
    for (const key of keys) {
      const value = settings.get(key);
      if (value !== undefined) return value;
    }
    return undefined;
  };

  const integrated = pick('integratedsecurity');
  if (integrated !== undefined && parseBoolean('integratedSecurity', integrated)) {
    throw new Error(
      'DATABASE_URL uses integratedSecurity=true, which the Node SQL Server driver does not support. ' +
        'Use SQL authentication: create a SQL login and set user= and password=.',
    );
  }

  const database = pick('database', 'initialcatalog');
  const user = pick('user', 'username', 'uid', 'userid');
  const password = pick('password', 'pwd');
  if (!database) throw new Error('DATABASE_URL must include database=<name>.');
  if (!user) throw new Error('DATABASE_URL must include user=<sql login>.');
  if (!password) throw new Error('DATABASE_URL must include password=<password>.');

  const encryptRaw = pick('encrypt');
  const trustRaw = pick('trustservercertificate');
  const timeoutRaw = pick('connecttimeout', 'connectiontimeout');

  let connectTimeoutSeconds = DEFAULT_CONNECT_TIMEOUT_SECONDS;
  if (timeoutRaw !== undefined) {
    const parsed = Number(timeoutRaw);
    if (!Number.isInteger(parsed) || parsed < 1) throw new Error('DATABASE_URL setting "connectTimeout" must be a positive whole number of seconds.');
    connectTimeoutSeconds = parsed;
  }

  return {
    server: host.server,
    ...(host.port !== undefined ? { port: host.port } : {}),
    database,
    user,
    password,
    connectionTimeout: connectTimeoutSeconds * 1000,
    pool: { max: 10, min: 0, idleTimeoutMillis: 30_000 },
    options: {
      encrypt: encryptRaw === undefined ? true : parseBoolean('encrypt', encryptRaw),
      trustServerCertificate: trustRaw === undefined ? false : parseBoolean('trustServerCertificate', trustRaw),
      ...(host.instanceName !== undefined ? { instanceName: host.instanceName } : {}),
    },
  };
}
