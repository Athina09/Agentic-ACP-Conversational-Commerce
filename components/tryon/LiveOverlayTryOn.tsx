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
  Upload,
  Image as ImageIcon,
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

type TryOnMode = "camera" | "upload";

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
  const [mode, setMode] = useState<TryOnMode>("camera");
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [landmarkerLoading, setLandmarkerLoading] = useState<boolean>(true);
  const [faceDetected, setFaceDetected] = useState<boolean>(false);
  const [uploadedImageSrc, setUploadedImageSrc] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameIdRef = useRef<number | null>(null);

  // Dynamic references for landmarker instance and loaded overlay asset
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const landmarkerRef = useRef<any>(null);
  const overlayImageRef = useRef<HTMLImageElement | null>(null);
  const userPhotoImgRef = useRef<HTMLImageElement | null>(null);

  const overlayAsset: OverlayAsset | null = product
    ? getOverlayAssetForProduct(product)
    : null;

  // Preload overlay image for earring/necklace mode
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
        runningMode: "IMAGE",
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

  // Render product overlay onto detected face landmarks on canvas
  const drawOverlayOnCanvas = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (ctx: CanvasRenderingContext2D, width: number, height: number, landmarks: any[]) => {
      if (!overlayAsset) return;

      if (overlayAsset.type === "lipstick") {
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

        // Cut out inner lip area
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
        const leftEar = landmarks[LEFT_EAR_INDEX];
        const rightEar = landmarks[RIGHT_EAR_INDEX];
        const nose = landmarks[NOSE_INDEX];

        if (leftEar && rightEar && nose) {
          const lx = leftEar.x * width;
          const ly = leftEar.y * height;
          const rx = rightEar.x * width;
          const ry = rightEar.y * height;

          const faceDist = Math.hypot(rx - lx, ry - ly);
          const angle = Math.atan2(ry - ly, rx - lx);
          const size = faceDist * 0.4 * (overlayAsset.scale || 1.0);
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
        const chin = landmarks[CHIN_INDEX];
        const leftEar = landmarks[LEFT_EAR_INDEX];
        const rightEar = landmarks[RIGHT_EAR_INDEX];

        if (chin && leftEar && rightEar) {
          const cx = chin.x * width;
          const cy = chin.y * height;
          const lx = leftEar.x * width;
          const rx = rightEar.x * width;

          const faceWidth = Math.abs(rx - lx);
          const necklaceWidth = faceWidth * 1.4 * (overlayAsset.scale || 1.0);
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
    },
    [overlayAsset]
  );

  // Process uploaded image and render landmark overlay
  const processUploadedImage = useCallback(
    async (imgSrc: string) => {
      if (!canvasRef.current) return;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = imgSrc;

      await new Promise((resolve) => {
        img.onload = resolve;
      });

      userPhotoImgRef.current = img;

      const width = img.width || 640;
      const height = img.height || 480;

      canvas.width = width;
      canvas.height = height;

      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      // Detect face landmarks on static uploaded image
      const landmarker = await initLandmarker();
      if (landmarker) {
        try {
          const results = landmarker.detect(img);
          if (results && results.faceLandmarks && results.faceLandmarks.length > 0) {
            setFaceDetected(true);
            drawOverlayOnCanvas(ctx, width, height, results.faceLandmarks[0]);
          } else {
            setFaceDetected(false);
          }
        } catch (err) {
          console.error("Landmarker detect error on uploaded image:", err);
          setFaceDetected(false);
        }
      }
    },
    [drawOverlayOnCanvas, initLandmarker]
  );

  // Live Camera frame detection loop
  const processFrame = useCallback(() => {
    if (mode !== "camera" || !videoRef.current || !canvasRef.current) return;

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

    ctx.clearRect(0, 0, width, height);

    const landmarker = landmarkerRef.current;
    if (landmarker && overlayAsset) {
      try {
        const results = landmarker.detect(video);
        if (results && results.faceLandmarks && results.faceLandmarks.length > 0) {
          setFaceDetected(true);
          drawOverlayOnCanvas(ctx, width, height, results.faceLandmarks[0]);
        } else {
          setFaceDetected(false);
        }
      } catch (e) {
        console.error("Error in camera frame processing:", e);
      }
    }

    animFrameIdRef.current = requestAnimationFrame(processFrame);
  }, [mode, overlayAsset, drawOverlayOnCanvas]);

  // Start Live Camera
  const startCamera = useCallback(async () => {
    setCameraError(null);
    setMode("camera");

    initLandmarker().catch((err) => {
      console.warn("Landmarker init error:", err);
    });

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError("Camera access is not supported by your browser.");
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setCameraActive(true);

      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current);
      animFrameIdRef.current = requestAnimationFrame(processFrame);
    } catch {
      setCameraError(
        "Camera permission blocked in browser settings. Please allow camera permissions for localhost, or switch to Upload Photo mode below."
      );
      setCameraActive(false);
    }
  }, [initLandmarker, processFrame]);

  // Handle Photo File Upload
  const handleFileUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;

      stopCamera();
      setMode("upload");
      setCameraError(null);

      const objectUrl = URL.createObjectURL(file);
      setUploadedImageSrc(objectUrl);
      void processUploadedImage(objectUrl);
    },
    [stopCamera, processUploadedImage]
  );

  // Manage modal lifecycle
  useEffect(() => {
    if (open) {
      if (mode === "camera") {
        startCamera();
      }
    } else {
      stopCamera();
      setUploadedImageSrc(null);
    }
    return () => {
      stopCamera();
    };
  }, [open, mode, startCamera, stopCamera]);

  if (!product || !overlayAsset) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto p-5 sm:rounded-2xl bg-white text-black border-zinc-200 shadow-2xl">
        <DialogHeader className="space-y-1 text-left border-b border-zinc-200 pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Badge className="bg-zinc-100 border border-zinc-300 text-black font-semibold text-xs gap-1 px-2.5 py-0.5 shadow-none">
                <Camera className="h-3.5 w-3.5" /> AR Try-On Studio
              </Badge>
              <span className="text-xs text-zinc-600 font-medium flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-zinc-600" /> Client-Side Only
              </span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7 rounded-full text-zinc-500 hover:text-black hover:bg-zinc-100"
              onClick={() => onOpenChange(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          <DialogTitle className="text-xl font-bold text-black flex items-center gap-2 pt-1 tracking-tight">
            Try-On: {product.name}
          </DialogTitle>
          <DialogDescription className="text-xs text-zinc-600">
            Use live camera or upload a photo to overlay product in real time.
          </DialogDescription>

          {/* Mode Selector Tabs */}
          <div className="flex items-center gap-2 pt-2">
            <Button
              type="button"
              variant={mode === "camera" ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setMode("camera");
                startCamera();
              }}
              className={`h-8 text-xs gap-1.5 font-medium ${
                mode === "camera" ? "bg-black text-white" : "border-zinc-300 text-black"
              }`}
            >
              <Camera className="h-3.5 w-3.5" /> Live Camera
            </Button>

            <Button
              type="button"
              variant={mode === "upload" ? "default" : "outline"}
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className={`h-8 text-xs gap-1.5 font-medium ${
                mode === "upload" ? "bg-black text-white" : "border-zinc-300 text-black"
              }`}
            >
              <Upload className="h-3.5 w-3.5" /> Upload Photo
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileUpload}
            />
          </div>
        </DialogHeader>

        {cameraError && mode === "camera" && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 flex items-center justify-between text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <VideoOff className="h-4 w-4 text-amber-700 shrink-0" />
              <span>{cameraError}</span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="h-7 text-xs border-amber-300 text-amber-900 bg-white hover:bg-amber-100 font-medium shrink-0 ml-2"
            >
              <Upload className="h-3 w-3 mr-1" /> Upload Photo Instead
            </Button>
          </div>
        )}

        {/* Main AR Display Container */}
        <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-zinc-50 border border-zinc-300 flex items-center justify-center my-2 shadow-sm">
          {/* HTML5 Live Video Element (Camera Mode) */}
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover transform -scale-x-100 ${
              mode === "camera" && cameraActive ? "block" : "hidden"
            }`}
          />

          {/* Overlay Canvas for Real-Time Render */}
          <canvas
            ref={canvasRef}
            className={`w-full h-full object-contain ${
              mode === "camera" ? "absolute inset-0 pointer-events-none transform -scale-x-100" : "block"
            }`}
          />

          {/* Centered Upload Option in Middle of White Screen */}
          {mode === "upload" && !uploadedImageSrc && (
            <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-3 bg-zinc-50 text-black z-10">
              <ImageIcon className="h-12 w-12 text-zinc-700 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-black">Upload a Photo from your Device</p>
                <p className="text-xs text-zinc-600 max-w-xs mx-auto">
                  Select a portrait or face photo to overlay {overlayAsset.type === "lipstick" ? overlayAsset.shadeName : overlayAsset.itemName}.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="bg-black text-white hover:bg-zinc-800 text-xs font-semibold px-4 py-2 mt-1"
              >
                <Upload className="h-4 w-4 mr-2" /> Choose Image File
              </Button>
            </div>
          )}

          {/* Loading Indicator */}
          {landmarkerLoading && (
            <div className="absolute inset-0 bg-white/90 backdrop-blur-sm flex flex-col items-center justify-center text-black gap-2 z-20">
              <RefreshCw className="h-7 w-7 animate-spin text-zinc-700" />
              <span className="text-xs font-semibold text-zinc-800">
                Initializing Face Landmark Tracker...
              </span>
            </div>
          )}

          {/* Status Badges Layered Over Viewport */}
          {!landmarkerLoading && (mode === "camera" ? cameraActive : uploadedImageSrc) && (
            <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none z-10">
              {faceDetected ? (
                <Badge className="bg-white/95 text-black border border-zinc-300 font-semibold text-[11px] gap-1 backdrop-blur-md shadow-sm">
                  <UserCheck className="h-3 w-3 text-black" />{" "}
                  {mode === "camera" ? "Live Face Tracking Active" : "Face Landmarks Overlay Applied"}
                </Badge>
              ) : (
                <Badge className="bg-white/95 text-zinc-800 border border-zinc-300 font-semibold text-[11px] gap-1 backdrop-blur-md shadow-sm">
                  <AlertCircle className="h-3 w-3 text-amber-600" />{" "}
                  {mode === "camera" ? "Position face in camera view" : "No face detected in photo"}
                </Badge>
              )}
            </div>
          )}

          {/* Active Product Overlay Info Pill */}
          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between bg-white/95 backdrop-blur-md border border-zinc-200 px-3 py-2 rounded-lg text-xs shadow-sm z-10">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-black" />
              <span className="font-semibold text-black">
                {overlayAsset.type === "lipstick"
                  ? `Shade: ${overlayAsset.shadeName}`
                  : `Item: ${overlayAsset.itemName}`}
              </span>
            </div>
            {overlayAsset.type === "lipstick" && (
              <div className="flex items-center gap-1.5">
                <span
                  className="h-3.5 w-3.5 rounded-full border border-zinc-300"
                  style={{ backgroundColor: overlayAsset.colorHex }}
                />
                <span className="text-[10px] text-zinc-600 uppercase font-mono">
                  {overlayAsset.colorHex}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-3 border-t border-zinc-200">
          <span className="text-[11px] text-zinc-500">
            Client-side AR tracking powered by MediaPipe.
          </span>
          <div className="flex items-center gap-2">
            {mode === "upload" && uploadedImageSrc && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-semibold px-3 border-zinc-300 text-black bg-white hover:bg-zinc-100"
              >
                <Upload className="h-3.5 w-3.5 mr-1" /> Re-upload Photo
              </Button>
            )}
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="text-xs font-semibold px-4 bg-black text-white hover:bg-zinc-800"
            >
              Stop Try-On
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
