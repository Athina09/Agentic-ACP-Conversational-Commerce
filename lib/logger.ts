/**
 * Structured Logger utility for backend API and pipeline execution.
 * Ensures base64 strings and large payload images are sanitized from logs for privacy & clean log outputs.
 */

type LogLevel = "info" | "warn" | "error" | "debug";

function sanitize(data: unknown): unknown {
  if (typeof data === "string") {
    if (data.startsWith("data:image/") || data.length > 500) {
      return `[TRUNCATED_IMAGE_DATA (${data.length} chars)]`;
    }
    return data;
  }
  if (Array.isArray(data)) {
    return data.map(sanitize);
  }
  if (data !== null && typeof data === "object") {
    const sanitizedObj: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      if (key.toLowerCase().includes("image") || key.toLowerCase().includes("photo") || key.toLowerCase().includes("base64")) {
        sanitizedObj[key] = typeof value === "string" ? `[TRUNCATED_IMAGE_DATA (${value.length} chars)]` : value;
      } else {
        sanitizedObj[key] = sanitize(value);
      }
    }
    return sanitizedObj;
  }
  return data;
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => {
    console.log(JSON.stringify({ level: "info", timestamp: new Date().toISOString(), message, ...(meta ? (sanitize(meta) as object) : {}) }));
  },
  warn: (message: string, meta?: Record<string, unknown>) => {
    console.warn(JSON.stringify({ level: "warn", timestamp: new Date().toISOString(), message, ...(meta ? (sanitize(meta) as object) : {}) }));
  },
  error: (message: string, meta?: Record<string, unknown>) => {
    console.error(JSON.stringify({ level: "error", timestamp: new Date().toISOString(), message, ...(meta ? (sanitize(meta) as object) : {}) }));
  },
  debug: (message: string, meta?: Record<string, unknown>) => {
    if (process.env.NODE_ENV !== "production") {
      console.debug(JSON.stringify({ level: "debug", timestamp: new Date().toISOString(), message, ...(meta ? (sanitize(meta) as object) : {}) }));
    }
  },
};
