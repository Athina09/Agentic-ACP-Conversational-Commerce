"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Gem, Loader2, Palette, Sparkles, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import "./fitting-room.css";

type CosmeticsStatus = {
  configured: boolean;
  skinAnalysis: boolean;
  foundation: boolean;
  jewelry: boolean;
};

type SkinAnalysis = {
  scores: Record<string, number>;
  summary: string;
};

type Recommendation = {
  name: string;
  hex?: string;
  reasoning: string;
};

function scoreLabel(key: string) {
  return key.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function CosmeticsRoomApp() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [skinAnalysis, setSkinAnalysis] = useState<SkinAnalysis | null>(null);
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

  function onPhotoChange(file: File | null) {
    setPhoto(file);
    setSkinAnalysis(null);
    setFoundation(null);
    setJewelry(null);
    setError(null);
    setPhotoUrl(file ? URL.createObjectURL(file) : null);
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

      if (action === "skin-analysis") setSkinAnalysis(json as SkinAnalysis);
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
              Skin analysis · shade &amp; jewelry recommendations
            </p>
          </div>
        </div>
      </header>

      {status && !status.configured ? (
        <div className="mx-auto mt-4 flex w-full max-w-6xl items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 sm:px-6">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>PERPLEXITY_API_KEY is not set — this room won&apos;t work until it&apos;s added to .env.local.</p>
        </div>
      ) : null}

      <div className="mx-auto mt-4 flex w-full max-w-6xl items-start gap-2 rounded-xl border border-black/[0.06] bg-[#f7f7f8] px-4 py-3 text-xs text-muted-foreground sm:px-6">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Powered by Perplexity vision — these are AI-estimated recommendations for shopping, not a rendered
          try-on preview or a medical diagnosis.
        </p>
      </div>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(320px,420px)_minmax(0,1fr)] lg:gap-10 lg:py-10">
        <aside className="min-w-0 lg:sticky lg:top-16 lg:self-start">
          <div className="overflow-hidden rounded-2xl border border-black/[0.06] bg-[#f7f7f8]">
            <div className="flex aspect-[3/4] items-center justify-center">
              {photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photoUrl} alt="Your photo" className="h-full w-full object-cover" />
              ) : (
                <div className="flex flex-col items-center gap-2 text-muted-foreground">
                  <Upload className="h-6 w-6" />
                  <span className="text-xs">Add a photo to get started</span>
                </div>
              )}
            </div>
          </div>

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
                  Wrinkles, spots, texture, redness — scored 0-100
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
                Analyze
              </Button>
            </div>

            {skinAnalysis ? (
              <div className="space-y-2">
                {skinAnalysis.summary ? (
                  <p className="text-xs text-muted-foreground">{skinAnalysis.summary}</p>
                ) : null}
                {Object.keys(skinAnalysis.scores).length > 0 ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {Object.entries(skinAnalysis.scores).map(([key, value]) => (
                      <div
                        key={key}
                        className="rounded-xl border border-black/[0.06] bg-[#f7f7f8] px-3 py-2"
                      >
                        <p className="text-[11px] text-muted-foreground">{scoreLabel(key)}</p>
                        <p className="text-sm font-medium">{Math.round(value)}</p>
                      </div>
                    ))}
                  </div>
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
        </section>
      </main>

      <footer className="border-t border-black/[0.06] px-4 py-5 text-center text-[11px] leading-relaxed text-muted-foreground sm:px-6">
        Photos are used only for the analysis.
      </footer>
    </div>
  );
}
