"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Eye, EyeOff, Gem, Loader2, Palette, Sparkles, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CosmeticsShop } from "@/components/fitting-room/CosmeticsShop";
import "./fitting-room.css";

type CosmeticsStatus = {
  configured: boolean;
  skinAnalysis: boolean;
  foundation: boolean;
  jewelry: boolean;
};

type SkinAnalysis = {
  scores: Record<string, number>;
  overlays: Record<string, string>;
  regions?: string[];
  summary: string;
};

type Recommendation = {
  name: string;
  hex?: string;
  reasoning: string;
};

/** Lower is better for every metric except hydration, where higher is better. */
const HIGHER_IS_BETTER = new Set(["hydration"]);
const METRIC_TINT: Record<string, string> = {
  redness: "#ef4444",
  oiliness: "#f59e0b",
  texture: "#8b5cf6",
  pores: "#3b82f6",
  blemishes: "#ec4899",
  hydration: "#06b6d4",
  pigment: "#a16207",
};

function scoreLabel(key: string) {
  return key.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

/** A concern reading — for hydration we invert so the bar still means "attention". */
function concernValue(key: string, value: number) {
  return HIGHER_IS_BETTER.has(key) ? 100 - value : value;
}

export function CosmeticsRoomApp() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [skinAnalysis, setSkinAnalysis] = useState<SkinAnalysis | null>(null);
  const [activeOverlays, setActiveOverlays] = useState<Set<string>>(new Set());
  const [foundation, setFoundation] = useState<Recommendation | null>(null);
  const [jewelry, setJewelry] = useState<Recommendation | null>(null);
  const [busy, setBusy] = useState<"skin-analysis" | "foundation" | "jewelry" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<CosmeticsStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/cosmetics-room");
        const json = (await res.json().catch(() => null)) as CosmeticsStatus | null;
        if (!cancelled && json) setStatus(json);
      } catch {
        /* leave status null — treat as unknown, don't block the UI on it */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const rankedScores = useMemo(() => {
    if (!skinAnalysis) return [];
    return Object.entries(skinAnalysis.scores).sort(
      (a, b) => concernValue(b[0], b[1]) - concernValue(a[0], a[1])
    );
  }, [skinAnalysis]);

  // Search chips for the shop section, built from what the analysis found.
  const shopSuggestions = useMemo(() => {
    const out: string[] = [];
    if (foundation?.name) {
      const undertone = /warm|cool|neutral/i.exec(foundation.reasoning || "")?.[0]?.toLowerCase();
      out.push(`${foundation.name} foundation${undertone ? ` ${undertone} undertone` : ""}`.trim());
    }
    const worst = rankedScores[0]?.[0];
    const concernSearch: Record<string, string> = {
      redness: "green colour corrector for redness",
      oiliness: "oil control mattifying primer",
      texture: "exfoliating AHA toner",
      pores: "pore minimizing primer",
      blemishes: "acne blemish spot treatment",
      pigment: "vitamin C pigmentation serum",
      hydration: "hydrating hyaluronic moisturizer",
    };
    if (worst && concernSearch[worst]) out.push(concernSearch[worst]);
    if (jewelry?.name) out.push(jewelry.name);
    out.push("matte lipstick", "concealer", "sunscreen SPF 50");
    return [...new Set(out)].slice(0, 6);
  }, [foundation, jewelry, rankedScores]);

  function onPhotoChange(file: File | null) {
    setPhoto(file);
    setSkinAnalysis(null);
    setActiveOverlays(new Set());
    setFoundation(null);
    setJewelry(null);
    setError(null);
    setPhotoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return file ? URL.createObjectURL(file) : null;
    });
  }

  function toggleOverlay(metric: string) {
    setActiveOverlays((prev) => {
      const next = new Set(prev);
      if (next.has(metric)) next.delete(metric);
      else next.add(metric);
      return next;
    });
  }

  async function runAction(action: "skin-analysis" | "foundation" | "jewelry") {
    if (!photo) {
      setError("Add a photo first.");
      return;
    }
    setError(null);
    setBusy(action);
    try {
      const form = new FormData();
      form.append("action", action);
      form.append("personImage", photo, photo.name || "person.jpg");

      const res = await fetch("/api/cosmetics-room", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Request failed.");

      if (action === "skin-analysis") {
        const result = json as SkinAnalysis;
        setSkinAnalysis(result);
        // Show the single biggest concern by default.
        const worst = Object.entries(result.scores).sort(
          (a, b) => concernValue(b[0], b[1]) - concernValue(a[0], a[1])
        )[0];
        setActiveOverlays(new Set(worst && result.overlays[worst[0]] ? [worst[0]] : []));
      }
      if (action === "foundation") setFoundation(json as Recommendation);
      if (action === "jewelry") setJewelry(json as Recommendation);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  const disabledBase = !photo || busy !== null;

  return (
    <div className="fitting-room flex min-h-dvh flex-col bg-white text-foreground">
      <header className="sticky top-0 z-10 border-b border-black/[0.06] bg-white/90 backdrop-blur-md">
        <div className="flex h-12 items-center gap-1.5 px-3 md:px-5">
          <Link
            href="/"
            className="fr-focus flex h-9 w-9 items-center justify-center rounded-lg text-foreground/70 transition-colors hover:bg-muted"
            aria-label="Back to chat"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0 px-1">
            <h1 className="truncate text-sm font-medium tracking-tight">Cosmetics Room</h1>
            <p className="truncate text-[11px] text-muted-foreground">
              On-device skin scan · shade &amp; jewelry recommendations
            </p>
          </div>
        </div>
      </header>

      {status && status.skinAnalysis === false ? (
        <div className="mx-auto mt-4 flex w-full max-w-6xl items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 sm:px-6">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            The skin-scan service isn&apos;t reachable. Start it from <code>services/skin-scan</code>{" "}
            (<code>docker compose up skin-scan</code> or <code>uv run uvicorn src.app.main:app --port 8000</code>),
            or set <code>SKIN_SCAN_URL</code>.
          </p>
        </div>
      ) : null}
      {status && status.foundation === false ? (
        <div className="mx-auto mt-2 flex w-full max-w-6xl items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 sm:px-6">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Foundation &amp; jewelry need <code>PERPLEXITY_API_KEY</code> in <code>.env.local</code>.
          </p>
        </div>
      ) : null}

      <div className="mx-auto mt-4 flex w-full max-w-6xl items-start gap-2 rounded-xl border border-black/[0.06] bg-[#f7f7f8] px-4 py-3 text-xs text-muted-foreground sm:px-6">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Skin analysis runs locally (OpenCV + MediaPipe, no photo leaves the box beyond the scan
          service). Shade &amp; jewelry are AI estimates for shopping — not a medical diagnosis.
        </p>
      </div>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(320px,420px)_minmax(0,1fr)] lg:gap-10 lg:py-10">
        <aside className="min-w-0 lg:sticky lg:top-16 lg:self-start">
          <div className="relative overflow-hidden rounded-2xl border border-black/[0.06] bg-[#f7f7f8]">
            <div className="relative flex aspect-[3/4] items-center justify-center">
              {photoUrl ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={photoUrl} alt="Your photo" className="h-full w-full object-cover" />
                  {skinAnalysis
                    ? [...activeOverlays].map((metric) =>
                        skinAnalysis.overlays[metric] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={metric}
                            src={skinAnalysis.overlays[metric]}
                            alt={`${scoreLabel(metric)} heatmap`}
                            className="pointer-events-none absolute inset-0 h-full w-full object-cover mix-blend-multiply"
                            style={{ opacity: 0.9 }}
                          />
                        ) : null
                      )
                    : null}
                </>
              ) : (
                <div className="flex flex-col items-center gap-2 text-muted-foreground">
                  <Upload className="h-6 w-6" />
                  <span className="text-xs">Add a photo to get started</span>
                </div>
              )}
            </div>
          </div>

          {skinAnalysis && Object.keys(skinAnalysis.overlays).length > 0 ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {Object.keys(skinAnalysis.scores)
                .filter((m) => skinAnalysis.overlays[m])
                .map((metric) => {
                  const on = activeOverlays.has(metric);
                  return (
                    <button
                      key={metric}
                      type="button"
                      onClick={() => toggleOverlay(metric)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors ${
                        on
                          ? "border-transparent bg-foreground text-background"
                          : "border-black/10 bg-white text-foreground hover:bg-muted"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: METRIC_TINT[metric] ?? "#888" }}
                        aria-hidden
                      />
                      {scoreLabel(metric)}
                      {on ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3 opacity-50" />}
                    </button>
                  );
                })}
            </div>
          ) : null}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => onPhotoChange(e.target.files?.[0] ?? null)}
          />
          <Button
            type="button"
            variant="outline"
            className="mt-3 w-full rounded-xl"
            onClick={() => fileInputRef.current?.click()}
          >
            {photo ? "Change photo" : "Upload photo"}
          </Button>

          {error ? (
            <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          ) : null}
        </aside>

        <section className="min-w-0 space-y-8">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-medium tracking-tight">Skin analysis</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Redness, oiliness, texture, pores, blemishes, hydration, pigmentation — scored 0–100
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                className="rounded-xl"
                disabled={disabledBase}
                onClick={() => runAction("skin-analysis")}
              >
                {busy === "skin-analysis" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Scan
              </Button>
            </div>

            {skinAnalysis ? (
              <div className="space-y-3">
                {skinAnalysis.summary ? (
                  <p className="text-xs text-muted-foreground">{skinAnalysis.summary}</p>
                ) : null}
                <ul className="space-y-1.5">
                  {rankedScores.map(([key, value]) => {
                    const shown = concernValue(key, value);
                    const on = activeOverlays.has(key);
                    const hasOverlay = Boolean(skinAnalysis.overlays[key]);
                    return (
                      <li key={key}>
                        <button
                          type="button"
                          onClick={() => hasOverlay && toggleOverlay(key)}
                          className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                            on ? "border-foreground/30 bg-[#f2f2f3]" : "border-black/[0.06] bg-[#f7f7f8]"
                          } ${hasOverlay ? "cursor-pointer hover:bg-[#f0f0f1]" : "cursor-default"}`}
                        >
                          <span className="w-24 shrink-0 text-[11px] text-muted-foreground">
                            {scoreLabel(key)}
                          </span>
                          <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-black/[0.08]">
                            <span
                              className="absolute inset-y-0 left-0 rounded-full"
                              style={{
                                width: `${Math.max(3, Math.min(100, shown))}%`,
                                backgroundColor: METRIC_TINT[key] ?? "#666",
                              }}
                            />
                          </span>
                          <span className="w-8 shrink-0 text-right text-xs font-medium tabular-nums">
                            {Math.round(value)}
                          </span>
                          {hasOverlay ? (
                            on ? (
                              <Eye className="h-3.5 w-3.5 shrink-0 text-foreground/70" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5 shrink-0 text-foreground/30" />
                            )
                          ) : (
                            <span className="h-3.5 w-3.5 shrink-0" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {skinAnalysis.regions && skinAnalysis.regions.length > 0 ? (
                  <p className="text-[11px] text-muted-foreground">
                    Regions read: {skinAnalysis.regions.join(", ")}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-medium tracking-tight">Foundation</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Best-matching shade for your tone</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-xl"
                disabled={disabledBase}
                onClick={() => runAction("foundation")}
              >
                {busy === "foundation" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Palette className="h-4 w-4" />
                )}
                Recommend
              </Button>
            </div>

            {foundation ? (
              <div className="flex items-start gap-3 rounded-xl border border-black/[0.06] bg-[#f7f7f8] px-3 py-2.5">
                {foundation.hex ? (
                  <span
                    className="mt-0.5 h-6 w-6 shrink-0 rounded-full border border-black/10"
                    style={{ backgroundColor: foundation.hex }}
                    aria-hidden
                  />
                ) : null}
                <div>
                  <p className="text-sm font-medium">{foundation.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{foundation.reasoning}</p>
                </div>
              </div>
            ) : null}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-medium tracking-tight">Jewelry</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">Best-matching piece for your look</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-xl"
                disabled={disabledBase}
                onClick={() => runAction("jewelry")}
              >
                {busy === "jewelry" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Gem className="h-4 w-4" />
                )}
                Recommend
              </Button>
            </div>

            {jewelry ? (
              <div className="rounded-xl border border-black/[0.06] bg-[#f7f7f8] px-3 py-2.5">
                <p className="text-sm font-medium">{jewelry.name}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">{jewelry.reasoning}</p>
              </div>
            ) : null}
          </div>

          <div className="border-t border-black/[0.06] pt-6">
            <CosmeticsShop
              suggestions={shopSuggestions}
              context={{
                summary: skinAnalysis?.summary,
                scores: skinAnalysis?.scores,
                foundation: foundation
                  ? { name: foundation.name, reasoning: foundation.reasoning }
                  : null,
                jewelry: jewelry ? { name: jewelry.name, reasoning: jewelry.reasoning } : null,
                regions: skinAnalysis?.regions,
              }}
            />
          </div>
        </section>
      </main>

      <footer className="border-t border-black/[0.06] px-4 py-5 text-center text-[11px] leading-relaxed text-muted-foreground sm:px-6">
        Photos are used only for the analysis.
      </footer>
    </div>
  );
}
