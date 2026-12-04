"use client";

import { useState } from "react";
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import type { UseFocusTrackerReturn } from "@/hooks/useFocusTracker";

interface WebcamPreviewCardProps {
  tracker: UseFocusTrackerReturn;
  isTrackingActive: boolean;
}

export function WebcamPreviewCard({
  tracker,
  isTrackingActive,
}: WebcamPreviewCardProps) {
  const [hidePreview, setHidePreview] = useState(false);
  const [showMetrics, setShowMetrics] = useState(false);

  const {
    videoRef,
    metrics,
    modelStatus,
    modelDelegate,
    modelError,
    cameraStatus,
    cameraError,
    retryCamera,
    retryModel,
  } = tracker;

  const isCameraReady = cameraStatus === "ready";

  return (
    <section className="flex flex-col rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-950 text-zinc-300">
            {isCameraReady ? (
              <Camera className="h-4 w-4" />
            ) : (
              <CameraOff className="h-4 w-4 text-zinc-500" />
            )}
          </div>
          <div>
            <h2 className="text-sm font-medium text-zinc-100">
              Vision Sensor
            </h2>
            <p className="text-xs text-zinc-400">
              {modelStatus === "loading" && "Loading FaceLandmarker model…"}
              {modelStatus === "ready" &&
                `Model ready (${modelDelegate ?? "GPU"}) · ${
                  isTrackingActive ? "Detecting" : "Standby"
                }`}
              {modelStatus === "error" && "Vision model failed to load"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setHidePreview((prev) => !prev)}
          aria-pressed={hidePreview}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
        >
          {hidePreview ? (
            <>
              <Eye className="h-3.5 w-3.5" />
              Show Camera Preview
            </>
          ) : (
            <>
              <EyeOff className="h-3.5 w-3.5" />
              Hide Camera Preview
            </>
          )}
        </button>
      </div>

      {/* Compact mirrored webcam viewport — <video> stays mounted even when visually hidden */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`h-full w-full -scale-x-100 object-cover transition-opacity duration-200 ${
            isCameraReady && !hidePreview
              ? "opacity-100"
              : "pointer-events-none opacity-0"
          }`}
        />

        {/* Hidden preview calm overlay */}
        {isCameraReady && hidePreview && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full border border-zinc-800 bg-zinc-900 text-zinc-400">
              <EyeOff className="h-4 w-4" />
            </div>
            <p className="text-sm font-medium text-zinc-200">
              Camera preview hidden
            </p>
            <p className="mt-1 max-w-xs text-xs text-zinc-500">
              {isTrackingActive
                ? "On-device focus detection continues running while preview is hidden."
                : "Start a study session to begin local attention detection."}
            </p>
          </div>
        )}

        {/* Initializing camera overlay */}
        {cameraStatus === "initializing" && (
          <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <div className="mb-2 h-5 w-5 animate-spin rounded-full border-2 border-zinc-700 border-t-zinc-300" />
            <p className="text-xs font-medium text-zinc-300">
              Requesting camera access…
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Video is processed strictly in memory on your device.
            </p>
          </div>
        )}

        {/* Camera error / permission denied overlay */}
        {(cameraStatus === "denied" ||
          cameraStatus === "unavailable" ||
          cameraStatus === "error") && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-zinc-950/95 px-6 text-center">
            <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full border border-rose-500/30 bg-rose-500/10 text-rose-400">
              <AlertCircle className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-zinc-100">
              {cameraStatus === "denied"
                ? "Camera Permission Required"
                : cameraStatus === "unavailable"
                ? "Camera Unavailable"
                : "Camera Error"}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-400">
              {cameraError}
            </p>
            <button
              type="button"
              onClick={retryCamera}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-zinc-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Camera
            </button>
          </div>
        )}

        {/* Live subtle corner status badge */}
        {isCameraReady && !hidePreview && (
          <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full border border-zinc-800/80 bg-zinc-950/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300 backdrop-blur-sm">
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isTrackingActive
                  ? metrics.faceDetected
                    ? "bg-emerald-400"
                    : "bg-amber-400"
                  : "bg-zinc-500"
              }`}
            />
            {isTrackingActive
              ? metrics.faceDetected
                ? "Face tracked"
                : "Searching face…"
              : "Preview only"}
          </div>
        )}
      </div>

      {/* Model error banner if MediaPipe fails to load */}
      {modelStatus === "error" && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
          <span>{modelError ?? "Failed to initialize vision model."}</span>
          <button
            type="button"
            onClick={retryModel}
            className="shrink-0 rounded-md border border-rose-400/30 bg-rose-950/60 px-2.5 py-1 font-medium text-rose-200 hover:bg-rose-900/60"
          >
            Retry
          </button>
        </div>
      )}

      {/* Collapsible Calibration & Debug Metrics */}
      <div className="mt-4 border-t border-zinc-800/80 pt-3">
        <button
          type="button"
          onClick={() => setShowMetrics((prev) => !prev)}
          aria-expanded={showMetrics}
          className="flex w-full items-center justify-between text-left text-xs font-medium text-zinc-400 transition-colors hover:text-zinc-200"
        >
          <span>Calibration &amp; Live Metrics</span>
          {showMetrics ? (
            <ChevronUp className="h-4 w-4" />
          ) : (
            <ChevronDown className="h-4 w-4" />
          )}
        </button>

        {showMetrics && (
          <div className="mt-3 space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/80 p-2.5">
                <p className="text-[11px] text-zinc-500">Eye Closure</p>
                <p className="mt-0.5 font-mono text-sm font-medium tabular-nums text-zinc-100">
                  {isTrackingActive ? metrics.eyeBlinkAvg.toFixed(2) : "—"}
                </p>
                <p className="mt-0.5 text-[10px] text-zinc-500">
                  Alert &gt; 0.65 (2.5s)
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/80 p-2.5">
                <p className="text-[11px] text-zinc-500">Head Yaw</p>
                <p className="mt-0.5 font-mono text-sm font-medium tabular-nums text-zinc-100">
                  {isTrackingActive && metrics.faceDetected
                    ? `${metrics.yaw >= 0 ? "+" : ""}${metrics.yaw.toFixed(1)}°`
                    : "—"}
                </p>
                <p className="mt-0.5 text-[10px] text-zinc-500">
                  Alert |yaw| &gt; 25°
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/80 p-2.5">
                <p className="text-[11px] text-zinc-500">Head Pitch</p>
                <p className="mt-0.5 font-mono text-sm font-medium tabular-nums text-zinc-100">
                  {isTrackingActive && metrics.faceDetected
                    ? `${metrics.pitch >= 0 ? "+" : ""}${metrics.pitch.toFixed(
                        1
                      )}°`
                    : "—"}
                </p>
                <p className="mt-0.5 text-[10px] text-zinc-500">
                  Alert &lt; -20° (4s)
                </p>
              </div>
            </div>

            {!isTrackingActive && (
              <p className="text-[11px] text-zinc-500">
                Metrics populate automatically while a focus session is active.
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
