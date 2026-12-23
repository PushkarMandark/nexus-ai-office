// Optional standalone server (used for quick web previews / automated API tests).
// The primary way to run Nexus is the Electron desktop app (`npm run dev` or `npm start`).
import { startNexusServer } from './app.mjs';

const prod = process.argv.includes('--prod');
const port = Number(process.env.PORT || 5173);
const dev = !prod;

try {
  const server = await startNexusServer({ dev, port, mode: 'web' });
  console.log(`\n  Nexus AI Office · ${dev ? 'dev' : 'production'} server`);
  console.log(`  → ${server.url}\n`);
  // Ctrl+C must also stop the agents and whatever they started.
  let closing = false;
  for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(name, () => {
      if (closing) return;
      closing = true;
      server.close().catch(() => {}).finally(() => process.exit(0));
    });
  }
} catch (err) {
  console.error('Failed to start Nexus server:', err);
  process.exit(1);
}
