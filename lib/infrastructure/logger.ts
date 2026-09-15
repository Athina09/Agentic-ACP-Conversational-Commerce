type LogFields = Record<string, unknown>;

export function redactLog(value: unknown): unknown {
  if (typeof value === "string") return value
    .replace(/([?&](?:api[_-]?key|key|token|access_token|secret)=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/(Bearer\s+)[A-Za-z0-9._~+\/-]+/gi, "$1[REDACTED]");
  if (Array.isArray(value)) return value.map(redactLog);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) =>
    [key, /^(?:api[_-]?key|authorization|password|secret|token|access_token)$/i.test(key) ? "[REDACTED]" : redactLog(item)]
  ));
  return value;
}

function write(level: string, fields: LogFields | string, message?: string) {
  if (typeof fields === "string") {
    console[level === "error" ? "error" : "warn"](`[${level}] ${redactLog(fields)}`);
    return;
  }
  const line = { level, msg: message, ...fields, time: new Date().toISOString() };
  const sink = level === "error" ? console.error : level === "info" ? console.info : console.warn;
  sink(JSON.stringify(redactLog(line)));
}

export const logger = {
  info(fields: LogFields | string, message?: string) {
    write("info", fields, message);
  },
  warn(fields: LogFields | string, message?: string) {
    write("warn", fields, message);
  },
  error(fields: LogFields | string, message?: string) {
    write("error", fields, message);
  },
};

export function requestLogger(requestId: string) {
  return {
    info: (fields: LogFields | string, message?: string) =>
      logger.info(typeof fields === "string" ? { requestId, msg: fields } : { requestId, ...fields }, message),
    warn: (fields: LogFields | string, message?: string) =>
      logger.warn(typeof fields === "string" ? { requestId, msg: fields } : { requestId, ...fields }, message),
    error: (fields: LogFields | string, message?: string) =>
      logger.error(typeof fields === "string" ? { requestId, msg: fields } : { requestId, ...fields }, message),
  };
}
