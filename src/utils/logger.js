const config = require('../config');

const LEVELS = { error: 0, warn: 1, info: 2, debug: 3 };

/**
 * Lightweight logger with level filtering and ISO timestamps.
 * Replace with winston or pino if you need file rotation / structured output.
 */
class Logger {
  constructor(context = 'APP') {
    this.context = context;
    this.level = LEVELS[config.logLevel] ?? LEVELS.info;
  }

  /** Internal — format and print a log line */
  _log(level, ...args) {
    if (LEVELS[level] > this.level) return;

    const ts = new Date().toISOString();
    const prefix = `[${ts}] [${level.toUpperCase().padEnd(5)}] [${this.context}]`;
    console[level === 'error' ? 'error' : level === 'warn' ? 'warn' : 'log'](prefix, ...args);
  }

  error(...args) { this._log('error', ...args); }
  warn(...args)  { this._log('warn', ...args); }
  info(...args)  { this._log('info', ...args); }
  debug(...args) { this._log('debug', ...args); }

  /** Create a child logger with a different context tag */
  child(context) {
    return new Logger(context);
  }
}

module.exports = new Logger();
