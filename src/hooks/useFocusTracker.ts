"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FaceLandmarker, FaceLandmarkerResult } from "@mediapipe/tasks-vision";
import { playFocusAlertChime } from "@/lib/audioAlert";
import type { FocusMetrics, FocusState } from "@/types/focus";

const WASM_BASE_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm";
const FACE_LANDMARKER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task";

let mediaPipeConsoleFilterRefs = 0;
let originalConsoleError: typeof console.error | null = null;
let landmarkerInitChain: Promise<void> = Promise.resolve();

function isMediaPipeDiagnosticLog(arg: unknown): "info" | "warn" | null {
  if (typeof arg !== "string") return null;
  const trimmed = arg.trimStart();
  if (trimmed.startsWith("INFO: ") || /^I\d{4}\s+\d{2}:\d{2}:\d{2}/.test(trimmed)) {
    return "info";
  }
  if (
    /^W\d{4}\s+\d{2}:\d{2}:\d{2}/.test(trimmed) ||
    /^WARNING:\s.*(?:TensorFlow|XNNPACK|MediaPipe|OpenGL)/i.test(trimmed)
  ) {
    return "warn";
  }
  return null;
}

/**
 * MediaPipe/TFLite WASM writes C++ INFO/WARNING logs (such as
 * "INFO: Created TensorFlow Lite XNNPACK delegate for CPU.") to stderr,
 * which Emscripten routes to console.error and triggers Next.js Dev Overlay.
 */
function acquireMediaPipeConsoleFilter(): () => void {
  if (typeof window === "undefined") return () => {};

  if (mediaPipeConsoleFilterRefs === 0) {
    const baseError = console.error.bind(console);
    originalConsoleError = console.error;
    console.error = (...args: unknown[]) => {
      const level = isMediaPipeDiagnosticLog(args[0]);
      if (level === "info") {
        console.info(...args);
        return;
      }
      if (level === "warn") {
        console.warn(...args);
        return;
      }
      baseError(...args);
    };
  }
  mediaPipeConsoleFilterRefs += 1;

  let released = false;
  return () => {
    if (released) return;
    released = true;
    mediaPipeConsoleFilterRefs = Math.max(0, mediaPipeConsoleFilterRefs - 1);
    if (mediaPipeConsoleFilterRefs === 0 && originalConsoleError) {
      console.error = originalConsoleError;
      originalConsoleError = null;
    }
  };
}

function closeLandmarkerSafely(landmarker: FaceLandmarker | null): void {
  if (!landmarker) return;
  try {
    landmarker.close();
  } catch (err) {
    console.warn("MediaPipe FaceLandmarker close skipped:", err);
  }
}

const AWAY_THRESHOLD_MS = 3000;
const DROWSY_BLINK_THRESHOLD = 0.65;
const DROWSY_DURATION_MS = 2500;
const DISTRACTED_YAW_DEG = 25;
const DISTRACTED_PITCH_DEG = -20;
const DISTRACTED_DURATION_MS = 4000;
const ALERT_COOLDOWN_MS = 10000;

const INITIAL_METRICS: FocusMetrics = {
  eyeBlinkAvg: 0,
  eyeBlinkLeft: 0,
  eyeBlinkRight: 0,
  yaw: 0,
  pitch: 0,
  faceDetected: false,
};

export interface UseFocusTrackerOptions {
  /** Only runs the requestAnimationFrame detectForVideo loop when true. */
  isActive: boolean;
  /** Disables audible focus alerts while preserving visual state tracking. */
  isMuted: boolean;
}

export interface UseFocusTrackerReturn {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  focusState: FocusState;
  metrics: FocusMetrics;
  modelStatus: "loading" | "ready" | "error";
  modelDelegate: "GPU" | "CPU" | null;
  modelError: string | null;
  cameraStatus: "initializing" | "ready" | "denied" | "unavailable" | "error";
  cameraError: string | null;
  retryCamera: () => void;
  retryModel: () => void;
}

function getBlendshapeScore(
  result: FaceLandmarkerResult,
  categoryName: string
): number {
  const categories = result.faceBlendshapes?.[0]?.categories;
  if (!categories) return 0;
  for (let i = 0; i < categories.length; i++) {
    if (categories[i].categoryName === categoryName) {
      return categories[i].score;
    }
  }
  return 0;
}

function extractYawAndPitchDegrees(result: FaceLandmarkerResult): {
  yaw: number;
  pitch: number;
} {
  const matrix = result.facialTransformationMatrixes?.[0];
  if (!matrix || matrix.data.length < 16) {
    return { yaw: 0, pitch: 0 };
  }

  const m = matrix.data;
  // MediaPipe MatrixData defaults to column-major (translation at m[12..14]),
  // but check layout defensively in case a runtime returns row-major.
  const isRowMajor =
    Math.abs(m[12]) < 1e-4 &&
    Math.abs(m[13]) < 1e-4 &&
    Math.abs(m[14]) < 1e-4 &&
    (Math.abs(m[3]) > 1e-3 || Math.abs(m[7]) > 1e-3 || Math.abs(m[11]) > 1e-3);

  const r02 = isRowMajor ? m[2] : m[8];
  const r12 = isRowMajor ? m[6] : m[9];
  const r22 = m[10];

  const radToDeg = 180 / Math.PI;
  const yaw = Math.atan2(r02, r22) * radToDeg;
  const pitch = Math.atan2(r12, Math.hypot(r02, r22)) * radToDeg;

  return { yaw, pitch };
}

function formatCameraError(err: unknown): {
  status: UseFocusTrackerReturn["cameraStatus"];
  message: string;
} {
  if (err instanceof DOMException) {
    if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
      return {
        status: "denied",
        message:
          "Camera access was denied. Allow camera permissions in your browser settings and click Retry Camera.",
      };
    }
    if (
      err.name === "NotFoundError" ||
      err.name === "DevicesNotFoundError" ||
      err.name === "OverconstrainedError"
    ) {
      return {
        status: "unavailable",
        message:
          "No webcam was detected on this device. Connect a camera and try again.",
      };
    }
    if (err.name === "NotReadableError" || err.name === "TrackStartError") {
      return {
        status: "error",
        message:
          "Your camera is currently in use by another application. Close the other app and retry.",
      };
    }
  }

  return {
    status: "error",
    message:
      err instanceof Error
        ? err.message
        : "Unable to access your camera. Please check browser permissions.",
  };
}

export function useFocusTracker({
  isActive,
  isMuted,
}: UseFocusTrackerOptions): UseFocusTrackerReturn {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lastTimestampRef = useRef<number>(-1);
  const lastUiSyncRef = useRef<number>(0);

  // State machine timing refs
  const awaySinceRef = useRef<number | null>(null);
  const drowsySinceRef = useRef<number | null>(null);
  const distractedSinceRef = useRef<number | null>(null);
  const prevStateRef = useRef<FocusState>("FOCUSED");
  const lastAlertTimeRef = useRef<number>(0);
  const isMutedRef = useRef<boolean>(isMuted);

  const [focusState, setFocusState] = useState<FocusState>("FOCUSED");
  const [metrics, setMetrics] = useState<FocusMetrics>(INITIAL_METRICS);
  const [modelStatus, setModelStatus] = useState<"loading" | "ready" | "error">(
    "loading"
  );
  const [modelDelegate, setModelDelegate] = useState<"GPU" | "CPU" | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);
  const [cameraStatus, setCameraStatus] =
    useState<UseFocusTrackerReturn["cameraStatus"]>("initializing");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [modelAttempt, setModelAttempt] = useState(0);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const retryCamera = useCallback(() => {
    setCameraAttempt((prev) => prev + 1);
  }, []);

  const retryModel = useCallback(() => {
    setModelAttempt((prev) => prev + 1);
  }, []);

  // 1. Load MediaPipe FaceLandmarker strictly on the client
  useEffect(() => {
    let cancelled = false;
    let createdLandmarker: FaceLandmarker | null = null;
    const releaseConsoleFilter = acquireMediaPipeConsoleFilter();

    async function createWithDelegate(
      LandmarkerClass: typeof FaceLandmarker,
      filesetResolver: Awaited<
        ReturnType<
          (typeof import("@mediapipe/tasks-vision"))["FilesetResolver"]["forVisionTasks"]
        >
      >,
      delegate: "GPU" | "CPU"
    ) {
      return LandmarkerClass.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath: FACE_LANDMARKER_MODEL_URL,
          delegate,
        },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
    }

    async function initLandmarker() {
      setModelStatus("loading");
      setModelDelegate(null);
      setModelError(null);

      try {
        // Yield a microtask so React StrictMode's immediate dev unmount/remount
        // cancels the first pass before downloading/creating a duplicate WASM graph.
        await Promise.resolve();
        if (cancelled) return;

        const vision = await import("@mediapipe/tasks-vision");
        if (cancelled) return;

        const { FaceLandmarker: LandmarkerClass, FilesetResolver } = vision;
        const filesetResolver =
          await FilesetResolver.forVisionTasks(WASM_BASE_URL);
        if (cancelled) return;

        let delegateUsed: "GPU" | "CPU" = "GPU";
        try {
          createdLandmarker = await createWithDelegate(
            LandmarkerClass,
            filesetResolver,
            "GPU"
          );
        } catch (gpuErr) {
          if (cancelled) return;
          console.warn(
            "MediaPipe GPU delegate failed; falling back to CPU delegate.",
            gpuErr
          );
          delegateUsed = "CPU";
          createdLandmarker = await createWithDelegate(
            LandmarkerClass,
            filesetResolver,
            "CPU"
          );
        }

        if (cancelled) {
          closeLandmarkerSafely(createdLandmarker);
          createdLandmarker = null;
          return;
        }

        landmarkerRef.current = createdLandmarker;
        createdLandmarker = null;
        setModelDelegate(delegateUsed);
        setModelStatus("ready");
      } catch (err) {
        if (cancelled) return;
        console.warn("Failed to initialize MediaPipe FaceLandmarker:", err);
        setModelStatus("error");
        setModelError(
          err instanceof Error
            ? err.message
            : "Failed to load the client-side vision model."
        );
      }
    }

    const runInit = landmarkerInitChain.then(initLandmarker, initLandmarker);
    landmarkerInitChain = runInit.catch(() => {});

    return () => {
      cancelled = true;
      closeLandmarkerSafely(landmarkerRef.current);
      landmarkerRef.current = null;
      closeLandmarkerSafely(createdLandmarker);
      createdLandmarker = null;
      void runInit.finally(() => {
        releaseConsoleFilter();
      });
    };
  }, [modelAttempt]);

  // 2. Initialize client-side webcam stream
  useEffect(() => {
    let cancelled = false;
    let localStream: MediaStream | null = null;
    const videoEl = videoRef.current;

    async function initCamera() {
      setCameraStatus("initializing");
      setCameraError(null);

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== "function"
      ) {
        setCameraStatus("unavailable");
        setCameraError(
          "Camera APIs are unavailable in this browser or insecure context (HTTPS/localhost required)."
        );
        return;
      }

      try {
        localStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 640 },
            height: { ideal: 480 },
          },
          audio: false,
        });

        if (cancelled) {
          localStream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = localStream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = localStream;
          await video.play().catch(() => {});
        }
        setCameraStatus("ready");
      } catch (err) {
        if (cancelled) return;
        const formatted = formatCameraError(err);
        setCameraStatus(formatted.status);
        setCameraError(formatted.message);
      }
    }

    void initCamera();

    return () => {
      cancelled = true;
      const activeStream = streamRef.current ?? localStream;
      if (activeStream) {
        activeStream.getTracks().forEach((track) => track.stop());
      }
      streamRef.current = null;
      if (videoEl && videoEl.srcObject === activeStream) {
        videoEl.srcObject = null;
      }
    };
  }, [cameraAttempt]);

  // Ensure video element stays bound to active stream if DOM remounts
  useEffect(() => {
    const video = videoRef.current;
    if (video && streamRef.current && video.srcObject !== streamRef.current) {
      video.srcObject = streamRef.current;
      void video.play().catch(() => {});
    }
  }, [cameraStatus]);

  // 3. Run detection in requestAnimationFrame ONLY when a study session is active
  useEffect(() => {
    const resetStateMachine = () => {
      awaySinceRef.current = null;
      drowsySinceRef.current = null;
      distractedSinceRef.current = null;
      prevStateRef.current = "FOCUSED";
      setFocusState("FOCUSED");
      setMetrics(INITIAL_METRICS);
    };

    if (!isActive || modelStatus !== "ready" || cameraStatus !== "ready") {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      if (!isActive) {
        resetStateMachine();
      }
      return;
    }

    let stopped = false;

    const processFrame = () => {
      if (stopped) return;

      const video = videoRef.current;
      const landmarker = landmarkerRef.current;

      if (
        video &&
        landmarker &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        const now = performance.now();
        const timestamp =
          now > lastTimestampRef.current ? now : lastTimestampRef.current + 1;
        lastTimestampRef.current = timestamp;

        let result: FaceLandmarkerResult | null = null;
        try {
          result = landmarker.detectForVideo(video, timestamp);
        } catch (err) {
          console.warn("FaceLandmarker detectForVideo frame skipped:", err);
        }

        if (result) {
          const faceDetected = result.faceLandmarks.length > 0;
          let eyeBlinkLeft = 0;
          let eyeBlinkRight = 0;
          let eyeBlinkAvg = 0;
          let yaw = 0;
          let pitch = 0;
          let nextState: FocusState = "FOCUSED";

          if (!faceDetected) {
            drowsySinceRef.current = null;
            distractedSinceRef.current = null;

            if (awaySinceRef.current === null) {
              awaySinceRef.current = now;
            }
            if (now - awaySinceRef.current > AWAY_THRESHOLD_MS) {
              nextState = "AWAY";
            } else {
              nextState = "FOCUSED";
            }
          } else {
            awaySinceRef.current = null;

            eyeBlinkLeft = getBlendshapeScore(result, "eyeBlinkLeft");
            eyeBlinkRight = getBlendshapeScore(result, "eyeBlinkRight");
            eyeBlinkAvg = (eyeBlinkLeft + eyeBlinkRight) / 2;

            const pose = extractYawAndPitchDegrees(result);
            yaw = pose.yaw;
            pitch = pose.pitch;

            if (eyeBlinkAvg > DROWSY_BLINK_THRESHOLD) {
              if (drowsySinceRef.current === null) {
                drowsySinceRef.current = now;
              }
            } else {
              drowsySinceRef.current = null;
            }

            if (
              Math.abs(yaw) > DISTRACTED_YAW_DEG ||
              pitch < DISTRACTED_PITCH_DEG
            ) {
              if (distractedSinceRef.current === null) {
                distractedSinceRef.current = now;
              }
            } else {
              distractedSinceRef.current = null;
            }

            const isDrowsy =
              drowsySinceRef.current !== null &&
              now - drowsySinceRef.current > DROWSY_DURATION_MS;
            const isDistracted =
              distractedSinceRef.current !== null &&
              now - distractedSinceRef.current > DISTRACTED_DURATION_MS;

            if (isDrowsy) {
              nextState = "DROWSY";
            } else if (isDistracted) {
              nextState = "DISTRACTED";
            } else {
              nextState = "FOCUSED";
            }
          }

          if (nextState !== prevStateRef.current) {
            if (
              (nextState === "DROWSY" || nextState === "DISTRACTED") &&
              !isMutedRef.current &&
              now - lastAlertTimeRef.current >= ALERT_COOLDOWN_MS
            ) {
              playFocusAlertChime(nextState);
              lastAlertTimeRef.current = now;
            }
            prevStateRef.current = nextState;
            setFocusState(nextState);
          }

          // Throttle React state updates for numeric telemetry (~10 Hz) while detection runs at full FPS
          if (now - lastUiSyncRef.current >= 100) {
            lastUiSyncRef.current = now;
            setMetrics({
              eyeBlinkAvg,
              eyeBlinkLeft,
              eyeBlinkRight,
              yaw,
              pitch,
              faceDetected,
            });
          }
        }
      }

      rafIdRef.current = requestAnimationFrame(processFrame);
    };

    rafIdRef.current = requestAnimationFrame(processFrame);

    return () => {
      stopped = true;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [isActive, modelStatus, cameraStatus]);

  return {
    videoRef,
    focusState,
    metrics,
    modelStatus,
    modelDelegate,
    modelError,
    cameraStatus,
    cameraError,
    retryCamera,
    retryModel,
  };
}
