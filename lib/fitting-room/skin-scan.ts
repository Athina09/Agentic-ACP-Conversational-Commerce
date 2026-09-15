/**
 * Client for the vendored skin-scan service (`services/skin-scan/`) — a local
 * FastAPI + OpenCV/MediaPipe pipeline that returns 7 on-device skin metrics with
 * heatmap overlays. No API key; it just needs to be running (see the repo README
 * / docker-compose). This replaces the Perplexity text estimate for the Cosmetics
 * Room's "Skin analysis" tab.
 */

export class SkinScanError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "SkinScanError";
    this.status = status;
  }
}

/** The seven maps skin-scan produces, worst-first is decided in the UI. */
export const SKIN_METRICS = [
  "redness",
  "oiliness",
  "texture",
  "pores",
  "blemishes",
  "hydration",
  "pigment",
] as const;
export type SkinMetric = (typeof SKIN_METRICS)[number];

export type SkinScanResult = {
  /** 0–100, higher = more of that concern (hydration is inverted by the UI copy). */
  scores: Record<string, number>;
  /** metric -> `data:image/png;base64,…` RGBA heatmap, same pixel size as the input. */
  overlays: Record<string, string>;
  regions: string[];
  summary: string;
};

type RawScan = {
  scores?: Record<string, number>;
  overlays?: Record<string, string>;
  regions?: string[];
  detail?: string;
};

export function skinScanUrl(): string {
  return (process.env.SKIN_SCAN_URL || "http://localhost:8000").replace(/\/+$/, "");
}

/** Quick reachability probe for the status endpoint (never throws). 5s, not the
 * original 1.5s: on a free-tier host (e.g. Render) that spins down when idle,
 * 1.5s always reported "unavailable" mid cold-start even though the service
 * works fine once awake — verified live against services/skin-scan on Render. */
export async function skinScanHealthy(timeoutMs = 5000): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${skinScanUrl()}/health`, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) return false;
    const body = (await res.json().catch(() => null)) as { ok?: boolean } | null;
    return Boolean(body?.ok);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

const METRIC_LABEL: Record<string, string> = {
  redness: "redness",
  oiliness: "oiliness",
  texture: "uneven texture",
  pores: "visible pores",
  blemishes: "blemishes",
  hydration: "low hydration",
  pigment: "pigmentation",
};

/** One friendly sentence from the two highest-scoring concerns. */
function summarize(scores: Record<string, number>): string {
  const ranked = Object.entries(scores)
    .filter(([key]) => key !== "hydration")
    .sort((a, b) => b[1] - a[1]);
  const top = ranked.filter(([, v]) => v >= 45).slice(0, 2).map(([k]) => METRIC_LABEL[k] ?? k);
  const hydration = scores.hydration;
  if (top.length === 0) {
    return typeof hydration === "number" && hydration < 40
      ? "Skin looks calm overall, though hydration reads a little low."
      : "Skin looks calm and even overall — nothing stands out.";
  }
  const concerns = top.length === 2 ? `${top[0]} and ${top[1]}` : top[0];
  return `Most noticeable right now: ${concerns}. The heatmaps show where.`;
}

export async function runSkinScan(image: File | Blob): Promise<SkinScanResult> {
  const form = new FormData();
  form.append("image", image, image instanceof File && image.name ? image.name : "face.jpg");

  let res: Response;
  try {
    res = await fetch(`${skinScanUrl()}/scan`, { method: "POST", body: form });
  } catch {
    throw new SkinScanError(
      "Can't reach the skin-scan service. Start it (see services/skin-scan) and try again.",
      503
    );
  }

  const body = (await res.json().catch(() => ({}))) as RawScan;
  if (!res.ok) {
    throw new SkinScanError(body.detail || `Skin scan failed (${res.status}).`, res.status);
  }

  const rawScores = body.scores ?? {};
  // skin-scan returns 0–1 floats; the UI works in 0–100.
  const scores = Object.fromEntries(
    Object.entries(rawScores).map(([key, value]) => [key, Math.round(Math.max(0, Math.min(1, value)) * 100)])
  );

  return {
    scores,
    overlays: body.overlays ?? {},
    regions: body.regions ?? [],
    summary: summarize(scores),
  };
}
