"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Sparkles, Upload, RefreshCw, CheckCircle2, AlertCircle } from "lucide-react";
import type { Product } from "@/lib/catalog";

interface TryOnModalProps {
  product: Product | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const SAMPLE_USER_IMAGE =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400' viewBox='0 0 400 400'><rect width='100%' height='100%' fill='%231e293b'/><circle cx='200' cy='150' r='60' fill='%23475569'/><path d='M80 340 C80 250, 320 250, 320 340 Z' fill='%23475569'/><text x='50%' y='92%' dominant-baseline='middle' text-anchor='middle' fill='%2394a3b8' font-family='sans-serif' font-size='18'>Default Photo (Click Upload to change)</text></svg>";

export function TryOnModal({ product, open, onOpenChange }: TryOnModalProps) {
  const [userImage, setUserImage] = useState<string>(SAMPLE_USER_IMAGE);
  const [loading, setLoading] = useState<boolean>(false);
  const [generatedResult, setGeneratedResult] = useState<{
    imageUrl?: string;
    description?: string;
    error?: string;
  } | null>(null);

  if (!product) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === "string") {
          setUserImage(reader.result);
          setGeneratedResult(null);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const handleRunTryOn = async () => {
    setLoading(true);
    setGeneratedResult(null);

    try {
      const res = await fetch("/api/tryon", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userImage,
          productName: product.name,
          productCategory: product.category,
          productImage: product.image_url,
          productDescription: product.description,
        }),
      });

      const data = await res.json();

      if (res.ok && (data.generatedImageUrl || data.description)) {
        setGeneratedResult({
          imageUrl: data.generatedImageUrl || product.image_url,
          description: data.description,
        });
      } else {
        setGeneratedResult({
          error: data.message || "Failed to generate virtual try-on visual.",
          imageUrl: product.image_url,
          description: data.descriptionPreview || data.message,
        });
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Network error during try-on request.";
      setGeneratedResult({ error: errorMsg });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-6 sm:rounded-2xl bg-slate-950 text-slate-50 border-slate-800">
        <DialogHeader className="space-y-1 text-left border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <Badge className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs gap-1 px-2.5 py-0.5">
              <Sparkles className="h-3 w-3 fill-amber-300 text-amber-300" /> AI Virtual Try-On
            </Badge>
            <span className="text-xs text-slate-400 font-medium">Privacy Guaranteed • In-Memory Processing Only</span>
          </div>
          <DialogTitle className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2">
            Try On {product.name}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-400">
            Upload your photo to virtually preview how this item looks on you powered by Google Gemini AI.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 my-4">
          {/* Input Section */}
          <div className="space-y-4 bg-slate-900/60 p-4 rounded-xl border border-slate-800">
            <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <Upload className="h-4 w-4 text-indigo-400" /> Step 1: Upload Your Photo
            </h3>

            <div className="relative aspect-square w-full rounded-xl overflow-hidden border-2 border-dashed border-slate-700 bg-slate-950 flex flex-col items-center justify-center group hover:border-indigo-500 transition-colors">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={userImage}
                alt="User Photo"
                className="w-full h-full object-cover"
              />
              <label className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex flex-col items-center justify-center gap-2 cursor-pointer transition-opacity text-white font-medium text-xs">
                <Upload className="h-6 w-6 text-indigo-400" />
                <span>Click to change photo</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Supports JPG, PNG, WEBP</span>
              <label className="text-indigo-400 hover:text-indigo-300 cursor-pointer font-semibold flex items-center gap-1">
                <Upload className="h-3 w-3" /> Change Photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Result / Target Product Section */}
          <div className="space-y-4 bg-slate-900/60 p-4 rounded-xl border border-slate-800 flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-200 flex items-center gap-2 mb-3">
                <Sparkles className="h-4 w-4 text-amber-400" /> Step 2: Virtual Preview Result
              </h3>

              <div className="relative aspect-square w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-950 flex items-center justify-center">
                {loading ? (
                  <div className="flex flex-col items-center gap-3 text-indigo-400">
                    <RefreshCw className="h-8 w-8 animate-spin" />
                    <span className="text-xs font-semibold animate-pulse">Generating Try-On Preview with Gemini AI...</span>
                  </div>
                ) : generatedResult?.imageUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={generatedResult.imageUrl}
                    alt="Try-On Result"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center text-center p-4 gap-2 text-slate-400">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="h-28 w-28 object-cover rounded-lg opacity-70 border border-slate-800 mb-2"
                    />
                    <p className="text-xs">Click <strong>Generate Try-On</strong> to preview this {product.category} item on your photo.</p>
                  </div>
                )}
              </div>

              {generatedResult?.description && (
                <div className="mt-3 p-3 rounded-lg bg-indigo-950/40 border border-indigo-800/40 text-xs text-indigo-200 space-y-1">
                  <div className="font-semibold flex items-center gap-1 text-indigo-300">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> AI Visualization Summary
                  </div>
                  <p className="leading-relaxed text-[11px] text-slate-300">{generatedResult.description}</p>
                </div>
              )}

              {generatedResult?.error && (
                <div className="mt-3 p-3 rounded-lg bg-rose-950/40 border border-rose-800/40 text-xs text-rose-300 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <div className="text-[11px]">{generatedResult.error}</div>
                </div>
              )}
            </div>

            <Button
              onClick={handleRunTryOn}
              disabled={loading}
              className="w-full mt-4 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-bold py-2.5 rounded-xl shadow-lg shadow-indigo-600/20 gap-2 text-sm transition-all"
            >
              {loading ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" /> Processing AI Try-On...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4 fill-amber-300 text-amber-300" /> Generate Virtual Try-On
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
