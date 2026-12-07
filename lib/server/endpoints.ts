import "server-only";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * The Colab servers' addresses change every time a session restarts. `npm run colab` writes the
 * current ones to .voice-endpoints.json (git-ignored), and the site reads that file on each request,
 * so a restarted Colab is picked up at once, without restarting the site. Falls back to .env.local.
 */
type Endpoints = Partial<Record<"VOICE_BASE_URL" | "VOICE_API_KEY" | "VOICE_CLONE_URL" | "VOICE_CLONE_TOKEN", string>>;

const FILE = join(process.cwd(), ".voice-endpoints.json");
let cached: { mtime: number; data: Endpoints } | null = null;

function live(): Endpoints {
  try {
    const mtime = statSync(FILE).mtimeMs;
    if (cached?.mtime === mtime) return cached.data;
    const data = JSON.parse(readFileSync(FILE, "utf8")) as Endpoints;
    cached = { mtime, data };
    return data;
  } catch {
    return {};
  }
}

export function endpoint(name: keyof Endpoints): string | undefined {
  return live()[name] || process.env[name] || undefined;
}
