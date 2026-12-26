import path from 'node:path';

export interface ServerConfig {
  port: number;
  host: string;
  dbPath: string;
  allowedOrigins: string[];
  rateLimitPerMinute: number;
  maxBodyBytes: number;
  reportHideThreshold: number;
}

export function loadConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  const port = overrides.port ?? Number(process.env.PORT ?? 4040);
  const host = overrides.host ?? process.env.HOST ?? '0.0.0.0';
  const dbPath =
    overrides.dbPath ??
    process.env.DB_PATH ??
    path.resolve(process.cwd(), 'data', 'athar-seal.sqlite');
  const rawOrigins = process.env.ALLOWED_ORIGINS ?? '*';
  const allowedOrigins =
    overrides.allowedOrigins ??
    rawOrigins
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  return {
    port: Number.isFinite(port) && port >= 0 ? port : 4040,
    host,
    dbPath,
    allowedOrigins,
    rateLimitPerMinute:
      overrides.rateLimitPerMinute ?? Number(process.env.RATE_LIMIT_PER_MIN ?? 90),
    maxBodyBytes: overrides.maxBodyBytes ?? Number(process.env.MAX_BODY_BYTES ?? 65_536),
    reportHideThreshold:
      overrides.reportHideThreshold ?? Number(process.env.REPORT_HIDE_THRESHOLD ?? 3),
  };
}
