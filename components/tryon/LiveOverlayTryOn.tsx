"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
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
  Camera,
  X,
  AlertCircle,
  VideoOff,
  Sparkles,
  ShieldCheck,
  RefreshCw,
  UserCheck,
} from "lucide-react";
import type { Product } from "@/lib/domain/product";
import {
  getOverlayAssetForProduct,
  type OverlayAsset,
} from "@/lib/tryon/overlay-assets";

interface LiveOverlayTryOnProps {
  product: Product | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Landmark index definitions for MediaPipe FaceMesh
const OUTER_LIP_INDICES = [
  61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146,
];
const INNER_LIP_INDICES = [
  78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95,
];
const LEFT_EAR_INDEX = 132;
const RIGHT_EAR_INDEX = 361;
const CHIN_INDEX = 152;
const NOSE_INDEX = 1;

export function LiveOverlayTryOn({
  product,
  open,
  onOpenChange,
}: LiveOverlayTryOnProps) {
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [landmarkerLoading, setLandmarkerLoading] = useState<boolean>(true);
  const [faceDetected, setFaceDetected] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameIdRef = useRef<number | null>(null);

  // Dynamic references for landmarker instance and loaded image asset
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const landmarkerRef = useRef<any>(null);
  const overlayImageRef = useRef<HTMLImageElement | null>(null);

  const overlayAsset: OverlayAsset | null = product
    ? getOverlayAssetForProduct(product)
    : null;

  // Preload image for earring/necklace mode
  useEffect(() => {
    if (overlayAsset && (overlayAsset.type === "earring" || overlayAsset.type === "necklace")) {
      const img = new Image();
      img.src = overlayAsset.imageUrl;
      img.onload = () => {
        overlayImageRef.current = img;
      };
    } else {
      overlayImageRef.current = null;
    }
  }, [overlayAsset]);

  // Stop camera and cleanup animation loop
  const stopCamera = useCallback(() => {
    if (animFrameIdRef.current) {
      cancelAnimationFrame(animFrameIdRef.current);
      animFrameIdRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setFaceDetected(false);
  }, []);

  // Initialize MediaPipe FaceLandmarker client-side
  const initLandmarker = useCallback(async () => {
    if (landmarkerRef.current) return landmarkerRef.current;

    try {
      setLandmarkerLoading(true);
      const vision = await import("@mediapipe/tasks-vision");
      const { FaceLandmarker, FilesetResolver } = vision;

      const fileset = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
      );

      const landmarker = await FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath:
            "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
          delegate: "GPU",
        },
        outputFaceBlendshapes: false,
        runningMode: "VIDEO",
        numFaces: 1,
      });

      landmarkerRef.current = landmarker;
      setLandmarkerLoading(false);
      return landmarker;
    } catch (err) {
      console.error("Failed to load MediaPipe FaceLandmarker:", err);
      setLandmarkerLoading(false);
      return null;
    }
  }, []);

  // Frame detection and canvas drawing loop
  const processFrame = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (video.readyState < 2) {
      animFrameIdRef.current = requestAnimationFrame(processFrame);
      return;
    }

    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Clear previous frame
    ctx.clearRect(0, 0, width, height);

    // Run MediaPipe detection if landmarker ready
    const landmarker = landmarkerRef.current;
    if (landmarker && overlayAsset) {
      try {
        const startTimeMs = performance.now();
        const results = landmarker.detectForVideo(video, startTimeMs);

        if (results && results.faceLandmarks && results.faceLandmarks.length > 0) {
          setFaceDetected(true);
          const landmarks = results.faceLandmarks[0];

          if (overlayAsset.type === "lipstick") {
            // Draw Lipstick Overlay
            ctx.save();
            ctx.fillStyle = overlayAsset.colorHex;
            ctx.globalAlpha = overlayAsset.opacity;

            // Outer Lip Path
            ctx.beginPath();
            OUTER_LIP_INDICES.forEach((idx, i) => {
              const pt = landmarks[idx];
              const x = pt.x * width;
              const y = pt.y * height;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.closePath();
            ctx.fill();

            // Cut out inner lip area for realistic teeth/mouth opening
            ctx.globalCompositeOperation = "destination-out";
            ctx.beginPath();
            INNER_LIP_INDICES.forEach((idx, i) => {
              const pt = landmarks[idx];
              const x = pt.x * width;
              const y = pt.y * height;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            });
            ctx.closePath();
            ctx.fill();

            ctx.restore();
          } else if (overlayAsset.type === "earring" && overlayImageRef.current) {
            // Draw Earring Overlay
            const leftEar = landmarks[LEFT_EAR_INDEX];
            const rightEar = landmarks[RIGHT_EAR_INDEX];
            const nose = landmarks[NOSE_INDEX];

            if (leftEar && rightEar && nose) {
              const lx = leftEar.x * width;
              const ly = leftEar.y * height;
              const rx = rightEar.x * width;
              const ry = rightEar.y * height;

              // Face width and rotation
              const faceDist = Math.hypot(rx - lx, ry - ly);
              const angle = Math.atan2(ry - ly, rx - lx);
              const size = (faceDist * 0.4) * (overlayAsset.scale || 1.0);

              const img = overlayImageRef.current;

              // Left Earring
              ctx.save();
              ctx.translate(lx, ly + (overlayAsset.offsetY || 10));
              ctx.rotate(angle);
              ctx.drawImage(img, -size / 2, 0, size, size * 1.6);
              ctx.restore();

              // Right Earring
              ctx.save();
              ctx.translate(rx, ry + (overlayAsset.offsetY || 10));
              ctx.rotate(angle);
              ctx.drawImage(img, -size / 2, 0, size, size * 1.6);
              ctx.restore();
            }
          } else if (overlayAsset.type === "necklace" && overlayImageRef.current) {
            // Draw Necklace Overlay
            const chin = landmarks[CHIN_INDEX];
            const leftEar = landmarks[LEFT_EAR_INDEX];
            const rightEar = landmarks[RIGHT_EAR_INDEX];

            if (chin && leftEar && rightEar) {
              const cx = chin.x * width;
              const cy = chin.y * height;
              const lx = leftEar.x * width;
              const rx = rightEar.x * width;

              const faceWidth = Math.abs(rx - lx);
              const necklaceWidth = (faceWidth * 1.4) * (overlayAsset.scale || 1.0);
              const necklaceHeight = necklaceWidth * 0.5;

              const angle = Math.atan2(rightEar.y - leftEar.y, rightEar.x - leftEar.x);
              const img = overlayImageRef.current;

              ctx.save();
              ctx.translate(cx, cy + (overlayAsset.offsetY || 35));
              ctx.rotate(angle);
              ctx.drawImage(img, -necklaceWidth / 2, 0, necklaceWidth, necklaceHeight);
              ctx.restore();
            }
          }
        } else {
          setFaceDetected(false);
        }
      } catch (e) {
        console.error("Error in frame processing:", e);
      }
    }

    animFrameIdRef.current = requestAnimationFrame(processFrame);
  }, [overlayAsset]);

  // Start Camera Stream
  const startCamera = useCallback(async () => {
    setCameraError(null);
    try {
      await initLandmarker();

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError("Camera access is not supported by your browser.");
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);

      // Start processing frames
      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current);
      animFrameIdRef.current = requestAnimationFrame(processFrame);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (
        msg.includes("Permission denied") ||
        msg.includes("NotAllowedError") ||
        msg.includes("PermissionDeniedError")
      ) {
        setCameraError(
          "Camera permission denied. Please allow camera access in browser settings."
        );
      } else {
        setCameraError("Unable to access camera feed on your device.");
      }
      setCameraActive(false);
    }
  }, [initLandmarker, processFrame]);

  // Manage modal lifecycle
  useEffect(() => {
    if (open) {
      startCamera();
    } else {
      stopCamera();
    }
    return () => {
      stopCamera();
    };
  }, [open, startCamera, stopCamera]);

  if (!product || !overlayAsset) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto p-5 sm:rounded-2xl bg-slate-950 text-slate-50 border-slate-800">
        <DialogHeader className="space-y-1 text-left border-b border-slate-800 pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Badge className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs gap-1 px-2.5 py-0.5">
                <Camera className="h-3.5 w-3.5" /> Real-Time AR Live Camera
              </Badge>
              <span className="text-xs text-slate-400 font-medium flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Client-Side Only
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 rounded-full text-slate-400 hover:text-white"
              onClick={() => onOpenChange(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <DialogTitle className="text-xl font-extrabold text-white flex items-center gap-2 pt-1">
            Live Try-On: {product.name}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-400">
            Real-time live camera overlay tracking your face landmarks automatically. No server upload.
          </DialogDescription>
        </DialogHeader>

        {/* Main AR Display Container */}
        <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 flex items-center justify-center my-2 shadow-2xl">
          {cameraError ? (
            <div className="p-6 text-center space-y-3 max-w-md">
              <VideoOff className="h-10 w-10 text-rose-400 mx-auto" />
              <p className="text-sm font-semibold text-rose-200">{cameraError}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={startCamera}
                className="text-xs border-slate-700 text-slate-200 hover:bg-slate-800"
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1" /> Retry Camera Access
              </Button>
            </div>
          ) : (
            <>
              {/* HTML5 Live Video Element */}
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-cover transform -scale-x-100"
              />

              {/* Overlay Canvas for Real-Time Render */}
              <canvas
                ref={canvasRef}
                className="absolute inset-0 w-full h-full object-cover pointer-events-none transform -scale-x-100"
              />

              {/* Loading Indicator */}
              {landmarkerLoading && (
                <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center text-indigo-400 gap-2">
                  <RefreshCw className="h-8 w-8 animate-spin" />
                  <span className="text-xs font-semibold text-slate-200">
                    Initializing Face Landmark Tracker...
                  </span>
                </div>
              )}

              {/* Status Badges Layered Over Video */}
              {cameraActive && !landmarkerLoading && (
                <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none">
                  {faceDetected ? (
                    <Badge className="bg-emerald-500/90 text-white font-medium text-[11px] gap-1 backdrop-blur-md">
                      <UserCheck className="h-3 w-3" /> Face Tracking Active
                    </Badge>
                  ) : (
                    <Badge className="bg-amber-500/90 text-white font-medium text-[11px] gap-1 backdrop-blur-md animate-pulse">
                      <AlertCircle className="h-3 w-3" /> Position face in camera view
                    </Badge>
                  )}
                </div>
              )}

              {/* Active Product Overlay Info Pill */}
              <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between bg-slate-950/80 backdrop-blur-md border border-slate-800/80 px-3 py-1.5 rounded-xl text-xs">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                  <span className="font-semibold text-slate-200">
                    {overlayAsset.type === "lipstick"
                      ? `Shade: ${overlayAsset.shadeName}`
                      : `Item: ${overlayAsset.itemName}`}
                  </span>
                </div>
                {overlayAsset.type === "lipstick" && (
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-white/50"
                      style={{ backgroundColor: overlayAsset.colorHex }}
                    />
                    <span className="text-[10px] text-slate-400 uppercase font-mono">
                      {overlayAsset.colorHex}
                    </span>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-2 border-t border-slate-800">
          <span className="text-[11px] text-slate-500">
            Client-side AR tracking powered by MediaPipe Vision.
          </span>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs font-semibold px-4"
          >
            Stop Live Try-On
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
