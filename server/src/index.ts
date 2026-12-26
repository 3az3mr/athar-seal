import { loadConfig } from './config.ts';
import { TraceDatabase } from './db.ts';
import { createAtharServer } from './app.ts';

async function main() {
  const config = loadConfig();
  const db = new TraceDatabase(config.dbPath);
  await db.seedIfEmpty();

  const server = createAtharServer({ config, db });

  server.listen(config.port, config.host, () => {
    const addr = server.address();
    const port = typeof addr === 'object' && addr ? addr.port : config.port;
    console.log(`Athar Seal API listening on http://${config.host}:${port} (db: ${config.dbPath})`);
  });

  const shutdown = () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start Athar Seal API:', err);
  process.exit(1);
});
