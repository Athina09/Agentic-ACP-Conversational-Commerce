type LogFields = Record<string, unknown>;

function write(level: string, fields: LogFields | string, message?: string) {
  if (typeof fields === "string") {
    console[level === "error" ? "error" : "warn"](`[${level}] ${fields}`);
    return;
  }
  const line = { level, msg: message, ...fields, time: new Date().toISOString() };
  const sink = level === "error" ? console.error : level === "info" ? console.info : console.warn;
  sink(JSON.stringify(line));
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
