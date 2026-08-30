#!/usr/bin/env node
/**
 * ACP Commerce dev entry — Next.js app.
 */
import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const children = [];

function run(cmd, args, opts = {}) {
  const isWin = process.platform === "win32";
  const executable = isWin && cmd === "npx" ? "npx.cmd" : cmd;
  const child = spawn(executable, args, {
    stdio: "inherit",
    cwd: opts.cwd || root,
    env: { ...process.env, ...(opts.env || {}) },
    shell: isWin,
  });
  children.push(child);
  child.on("exit", (code, signal) => {
    if (signal) return;
    if (opts.critical && code && code !== 0) {
      shutdown(code);
    }
  });
  return child;
}

function shutdown(code = 0) {
  for (const child of children) {
    try {
      child.kill("SIGTERM");
    } catch {
      /* ignore */
    }
  }
  setTimeout(() => process.exit(code), 200);
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

console.log("[acp] Next.js → :3000");
run("npx", ["next", "dev"], { critical: true });
