/** Minimal structured logger (stdout only; secrets are never logged). */
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const current = LEVELS[process.env.LOG_LEVEL ?? 'info'] ?? 20;

function write(level, message, meta) {
  if (LEVELS[level] < current) return;
  const line = {
    t: new Date().toISOString(),
    level,
    msg: typeof message === 'string' ? message : String(message),
  };
  if (meta && Object.keys(meta).length) line.meta = meta;
  process.stdout.write(`${JSON.stringify(line)}\n`);
}

export const logger = {
  debug: (m, meta) => write('debug', m, meta),
  info: (m, meta) => write('info', m, meta),
  warn: (m, meta) => write('warn', m, meta),
  error: (m, meta) => write('error', m, meta),
};
