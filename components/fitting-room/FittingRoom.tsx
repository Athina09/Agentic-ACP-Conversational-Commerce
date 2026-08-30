"use client";

import { useRef, useState } from "react";
import { Upload, Loader2, RotateCcw, AlertCircle, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FittingProduct } from "@/lib/fitting-room/products";
import { cn } from "@/lib/utils";

type Props = {
  selected: FittingProduct | null;
};

function firstImageFile(files: FileList | null | undefined): File | null {
  if (!files?.length) return null;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    if (f.type.startsWith("image/")) return f;
  }
  return null;
}

export function FittingRoom({ selected }: Props) {
  const [personFile, setPersonFile] = useState<File | null>(null);
  const [personPreview, setPersonPreview] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  function handleFile(file: File | null) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please drop a photo (JPG or PNG).");
      return;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    previewUrlRef.current = url;
    setPersonFile(file);
    setResultUrl(null);
    setError(null);
    setPersonPreview(url);
  }

  async function runTryOn() {
    if (!personFile || !selected) return;
    setLoading(true);
    setError(null);
    setResultUrl(null);
    try {
      const body = new FormData();
      body.set("personImage", personFile);
      body.set("garmentImageUrl", selected.image);
      body.set("productId", selected.id);
      body.set("productName", selected.name);
      body.set("productCategory", selected.category);
      const res = await fetch("/api/tryon", { method: "POST", body });
      const json = await res
        .json()
        .catch(() => ({}) as { url?: string; error?: string });
      if (!res.ok) {
        throw new Error(
          json.error || `Generation failed (${res.status}). Please try again.`
        );
      }
      if (!json.url) throw new Error("Generation returned no image. Please try again.");
      setResultUrl(json.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  const displayImage = resultUrl ?? personPreview;
  const canRun = Boolean(personFile && selected && !loading);

  return (
    <div className="flex flex-col gap-3">
      <div
        className={cn(
          "relative flex aspect-[3/4] w-full max-w-[420px] items-center justify-center overflow-hidden rounded-2xl border bg-[#f7f7f8] transition-colors",
          dragOver ? "border-foreground/40 bg-muted" : "border-black/[0.08]",
          displayImage && "bg-black/[0.03]"
        )}
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "copy";
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setDragOver(false);
          const file = firstImageFile(e.dataTransfer.files);
          if (!file) {
            setError("Please drop a photo (JPG or PNG).");
            return;
          }
          handleFile(file);
        }}
      >
        {displayImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={displayImage}
            alt={resultUrl ? `${selected?.name} try-on result` : "Your photo"}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="fr-focus flex cursor-pointer flex-col items-center gap-3 px-6 text-center"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white shadow-sm ring-1 ring-black/[0.06]">
              <ImagePlus className="h-5 w-5 text-foreground/70" />
            </span>
            <span className="max-w-[12rem] text-sm leading-snug text-muted-foreground">
              {dragOver ? "Drop photo to upload" : "Drop or click a full-length photo"}
            </span>
          </button>
        )}

        {displayImage && !loading ? (
          <button
            type="button"
            className="absolute inset-0 cursor-pointer"
            aria-label="Replace photo"
            onClick={() => inputRef.current?.click()}
          />
        ) : null}

        {loading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/70 backdrop-blur-[2px]">
            <Loader2 className="h-5 w-5 animate-spin text-foreground/70" />
            <span className="text-xs text-muted-foreground">Fitting the garment…</span>
          </div>
        ) : null}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0] ?? null)}
      />

      {error ? (
        <div className="flex max-w-[420px] items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="flex max-w-[420px] flex-col gap-2">
        {personPreview ? (
          <Button
            type="button"
            variant="outline"
            className="h-10 rounded-xl"
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="h-4 w-4" />
            Change photo
          </Button>
        ) : null}

        <Button
          type="button"
          className="h-11 rounded-xl text-sm"
          disabled={!canRun}
          onClick={() => void runTryOn()}
        >
          {loading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Rendering
            </>
          ) : resultUrl ? (
            <>
              <RotateCcw className="h-4 w-4" />
              Try again
            </>
          ) : (
            "Try it on"
          )}
        </Button>

        <p className="px-1 text-center text-xs text-muted-foreground">
          {selected ? (
            <>
              Fitting <span className="font-medium text-foreground">{selected.name}</span>
            </>
          ) : (
            "Select a piece from the rack to begin"
          )}
        </p>
      </div>
    </div>
  );
}
