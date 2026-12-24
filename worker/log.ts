// One JSON object per line on stdout (console.log), as the team standard asks
// of Workers. Never log tokens, Authorization, full query strings or content.

import type { LogLevel } from "./env";

const ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

export type Logger = (level: LogLevel, msg: string, fields?: Record<string, unknown>) => void;

export function createLogger(minimum: LogLevel, base: Record<string, unknown> = {}): Logger {
  return (level, msg, fields = {}) => {
    if (ORDER[level] < ORDER[minimum]) return;
    console.log(JSON.stringify({ time: new Date().toISOString(), level, msg, ...base, ...fields }));
  };
}
