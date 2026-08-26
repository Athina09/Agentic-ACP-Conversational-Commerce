"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Sparkles,
  Upload,
  Camera,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  RotateCcw,
} from "lucide-react";
import type { Product } from "@/lib/domain/product";

interface TryOnModalProps {
  product: Product | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface TryOnResultState {
  generatedImageBase64?: string;
  description?: string;
  disclaimer?: string;
  error?: string;
}

export function TryOnModal({ product, open, onOpenChange }: TryOnModalProps) {
  const [activeTab, setActiveTab] = useState<"upload" | "camera">("upload");
  const [userImage, setUserImage] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<TryOnResultState | null>(null);

  // Camera state
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const stopCamera = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError("Camera access is not supported by your browser. Please upload a photo instead.");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });

      mediaStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("Permission denied") || msg.includes("NotAllowedError") || msg.includes("PermissionDeniedError")) {
        setCameraError("Camera permission denied. Please allow camera access in your browser settings or upload a photo.");
      } else {
        setCameraError("Unable to access camera. Please upload a photo from your device.");
      }
      setCameraActive(false);
    }
  }, []);

  // Handle modal open/close & tab change
  useEffect(() => {
    if (open && activeTab === "camera" && !userImage) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open, activeTab, userImage, startCamera, stopCamera]);

  if (!product) return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        setResult({ error: "Selected file exceeds 10MB limit. Please choose a smaller photo." });
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === "string") {
          setUserImage(reader.result);
          setResult(null);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const capturePhoto = () => {
    if (videoRef.current) {
      const video = videoRef.current;
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 640;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.9);
        setUserImage(dataUrl);
        setResult(null);
        stopCamera();
      }
    }
  };

  const handleRunTryOn = async () => {
    if (!userImage) return;

    setLoading(true);
    setResult(null);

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

      if (res.ok && data.generatedImageBase64) {
        setResult({
          generatedImageBase64: data.generatedImageBase64,
          description: data.description,
          disclaimer: data.disclaimer,
        });
      } else {
        setResult({
          error: data.message || "Failed to generate virtual try-on preview.",
        });
      }
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Network error during try-on request.";
      setResult({ error: errorMsg });
    } finally {
      setLoading(false);
    }
  };

  const resetPhoto = () => {
    setUserImage(null);
    setResult(null);
    if (activeTab === "camera") {
      startCamera();
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto p-6 sm:rounded-2xl bg-slate-950 text-slate-50 border-slate-800">
        <DialogHeader className="space-y-1.5 text-left border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2">
            <Badge className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-xs gap-1 px-2.5 py-0.5">
              <Sparkles className="h-3 w-3 fill-amber-300 text-amber-300" /> AI Virtual Try-On
            </Badge>
            <span className="text-xs text-slate-400 font-medium flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> In-Memory Privacy Protected
            </span>
          </div>
          <DialogTitle className="text-2xl font-extrabold tracking-tight text-white flex items-center gap-2">
            Try On {product.name}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-400">
            Upload or capture your photo to see an AI-generated preview of yourself with this item powered by Gemini 2.5 Flash Image.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 my-3">
          {/* Step 1: User Photo Input Section */}
          <div className="space-y-3 bg-slate-900/60 p-4 rounded-xl border border-slate-800 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                  1. Your Photo Input
                </h3>
                {!userImage && (
                  <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("upload");
                        stopCamera();
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1 ${
                        activeTab === "upload"
                          ? "bg-indigo-600 text-white shadow"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <Upload className="h-3 w-3" /> Upload
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("camera");
                        startCamera();
                      }}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors flex items-center gap-1 ${
                        activeTab === "camera"
                          ? "bg-indigo-600 text-white shadow"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <Camera className="h-3 w-3" /> Camera
                    </button>
                  </div>
                )}
              </div>

              <div className="relative aspect-square w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-950 flex flex-col items-center justify-center">
                {userImage ? (
                  <div className="relative w-full h-full group">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={userImage}
                      alt="Uploaded User Photo"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 flex items-center justify-center gap-2 transition-opacity">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={resetPhoto}
                        className="text-xs font-semibold gap-1 bg-slate-900 text-white border border-slate-700"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Retake / Change
                      </Button>
                    </div>
                  </div>
                ) : activeTab === "upload" ? (
                  <label className="w-full h-full flex flex-col items-center justify-center p-6 text-center cursor-pointer hover:bg-slate-900/50 transition-colors group">
                    <Upload className="h-10 w-10 text-indigo-400 mb-2 group-hover:scale-110 transition-transform" />
                    <span className="text-sm font-semibold text-slate-200">Click to upload photo</span>
                    <span className="text-[11px] text-slate-500 mt-1">PNG, JPG, WEBP (Max 10MB)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                ) : (
                  /* Camera Mode */
                  <div className="w-full h-full relative flex flex-col items-center justify-center bg-slate-950">
                    {cameraError ? (
                      <div className="p-4 text-center space-y-2 text-xs">
                        <AlertCircle className="h-8 w-8 text-amber-400 mx-auto" />
                        <p className="text-amber-200">{cameraError}</p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setActiveTab("upload")}
                          className="mt-2 text-xs border-slate-700 text-slate-200"
                        >
                          Switch to File Upload
                        </Button>
                      </div>
                    ) : (
                      <>
                        <video
                          ref={videoRef}
                          playsInline
                          muted
                          className="w-full h-full object-cover"
                        />
                        <Button
                          type="button"
                          onClick={capturePhoto}
                          disabled={!cameraActive}
                          className="absolute bottom-3 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold rounded-full px-4 py-1.5 shadow-lg flex items-center gap-1.5"
                        >
                          <Camera className="h-4 w-4" /> Snap Photo
                        </Button>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Run Generation Action Button */}
            <div className="pt-3">
              <Button
                onClick={handleRunTryOn}
                disabled={!userImage || loading}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-bold py-2.5 rounded-xl shadow-lg shadow-indigo-600/20 gap-2 text-xs transition-all disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <RefreshCw className="h-4 w-4 animate-spin" /> Generating AI Try-On...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 fill-amber-300 text-amber-300" /> Generate Virtual Try-On
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Step 2: AI Result Section */}
          <div className="space-y-3 bg-slate-900/60 p-4 rounded-xl border border-slate-800 flex flex-col justify-between">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5 mb-3">
                2. AI Try-On Preview
              </h3>

              <div className="relative aspect-square w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-950 flex items-center justify-center">
                {loading ? (
                  <div className="flex flex-col items-center text-center p-6 gap-3 text-indigo-400">
                    <RefreshCw className="h-10 w-10 animate-spin text-indigo-500" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-slate-200 animate-pulse">
                        Generating AI Preview with Gemini...
                      </p>
                      <p className="text-[11px] text-slate-400">
                        This can take up to 20 seconds.
                      </p>
                    </div>
                  </div>
                ) : result?.generatedImageBase64 ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={result.generatedImageBase64}
                    alt="AI Try-On Result"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center text-center p-4 gap-2 text-slate-400">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="h-28 w-28 object-cover rounded-xl opacity-60 border border-slate-800 mb-1"
                    />
                    <p className="text-xs text-slate-300 font-medium">
                      Select or snap a photo and click <strong>Generate Virtual Try-On</strong>.
                    </p>
                  </div>
                )}
              </div>

              {/* Success Result Info */}
              {result?.description && (
                <div className="mt-3 p-3 rounded-lg bg-indigo-950/40 border border-indigo-800/40 text-xs text-indigo-200 space-y-1.5">
                  <div className="font-semibold flex items-center gap-1 text-indigo-300">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" /> AI Visualization Summary
                  </div>
                  <p className="leading-relaxed text-[11px] text-slate-300">{result.description}</p>
                  {result.disclaimer && (
                    <p className="text-[10px] text-slate-400 italic pt-1 border-t border-indigo-900/60 leading-tight">
                      {result.disclaimer}
                    </p>
                  )}
                </div>
              )}

              {/* Error Alert */}
              {result?.error && (
                <div className="mt-3 p-3 rounded-lg bg-rose-950/50 border border-rose-800/50 text-xs text-rose-300 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <span className="font-bold block">Try-On Failed</span>
                    <p className="text-[11px] text-rose-200 leading-normal">{result.error}</p>
                  </div>
                </div>
              )}
            </div>

            {result?.generatedImageBase64 && (
              <Button
                type="button"
                variant="outline"
                onClick={resetPhoto}
                className="w-full text-xs font-semibold border-slate-700 text-slate-300 hover:bg-slate-800"
              >
                Try Another Photo
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
