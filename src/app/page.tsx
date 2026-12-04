"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
  Coffee,
  BookOpen,
} from "lucide-react";
import { useFocusTracker } from "@/hooks/useFocusTracker";
import { primeAudioAlert } from "@/lib/audioAlert";
import {
  clearSessions,
  formatClock,
  getServerSessionsSnapshot,
  loadSessions,
  saveSession,
  subscribeSessions,
} from "@/lib/sessionStorage";
import { WebcamPreviewCard } from "@/components/WebcamPreviewCard";
import { SessionHistory } from "@/components/SessionHistory";
import type {
  FocusState,
  PomodoroPreset,
  SessionRecord,
  TimerPhase,
} from "@/types/focus";

const PRESET_CONFIG: Record<
  Exclude<PomodoroPreset, "Custom">,
  { focus: number; break: number; label: string }
> = {
  "25/5": { focus: 25, break: 5, label: "Pomodoro" },
  "50/10": { focus: 50, break: 10, label: "Deep Work" },
};

const STATUS_BADGE_MAP: Record<
  FocusState,
  { label: string; pillClass: string; dotClass: string }
> = {
  FOCUSED: {
    label: "Focused",
    pillClass: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
    dotClass: "bg-emerald-400",
  },
  DROWSY: {
    label: "Drowsy",
    pillClass: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    dotClass: "bg-amber-400",
  },
  DISTRACTED: {
    label: "Distracted",
    pillClass: "border-rose-500/30 bg-rose-500/10 text-rose-300",
    dotClass: "bg-rose-400",
  },
  AWAY: {
    label: "Away",
    pillClass: "border-amber-500/30 bg-amber-500/10 text-amber-300",
    dotClass: "bg-amber-400",
  },
};

export default function HomePage() {
  const [preset, setPreset] = useState<PomodoroPreset>("25/5");
  const [customFocusMin, setCustomFocusMin] = useState<number>(30);
  const [customBreakMin, setCustomBreakMin] = useState<number>(5);
  const [customFocusInput, setCustomFocusInput] = useState<string>("30");
  const [customBreakInput, setCustomBreakInput] = useState<string>("5");

  const [phase, setPhase] = useState<TimerPhase>("focus");
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Live session analytics
  const [totalElapsedSeconds, setTotalElapsedSeconds] = useState<number>(0);
  const [focusedSeconds, setFocusedSeconds] = useState<number>(0);
  const [distractedOrDrowsySeconds, setDistractedOrDrowsySeconds] =
    useState<number>(0);
  const [awaySeconds, setAwaySeconds] = useState<number>(0);
  const [distractionCount, setDistractionCount] = useState<number>(0);

  // Persisted session history via external store (hydration-safe)
  const sessions = useSyncExternalStore(
    subscribeSessions,
    loadSessions,
    getServerSessionsSnapshot
  );
  const [lastSavedNotice, setLastSavedNotice] = useState<string | null>(null);

  const isTrackingActive = isRunning && phase === "focus";
  const tracker = useFocusTracker({
    isActive: isTrackingActive,
    isMuted,
  });

  // Refs for deterministic 1-second interval accumulation without tearing down timers
  const focusStateRef = useRef<FocusState>(tracker.focusState);
  const prevTrackedStateRef = useRef<FocusState>("FOCUSED");
  const secondsLeftRef = useRef<number>(secondsLeft);
  const statsRef = useRef({
    totalElapsedSeconds: 0,
    focusedSeconds: 0,
    distractedOrDrowsySeconds: 0,
    awaySeconds: 0,
    distractionCount: 0,
  });

  useEffect(() => {
    focusStateRef.current = tracker.focusState;
  }, [tracker.focusState]);

  useEffect(() => {
    secondsLeftRef.current = secondsLeft;
  }, [secondsLeft]);

  const plannedFocusMinutes = useMemo(() => {
    if (preset === "Custom") {
      return Math.max(1, Math.min(180, customFocusMin || 1));
    }
    return PRESET_CONFIG[preset].focus;
  }, [preset, customFocusMin]);

  const plannedBreakMinutes = useMemo(() => {
    if (preset === "Custom") {
      return Math.max(1, Math.min(60, customBreakMin || 1));
    }
    return PRESET_CONFIG[preset].break;
  }, [preset, customBreakMin]);

  const resetLiveMetrics = useCallback(() => {
    statsRef.current = {
      totalElapsedSeconds: 0,
      focusedSeconds: 0,
      distractedOrDrowsySeconds: 0,
      awaySeconds: 0,
      distractionCount: 0,
    };
    prevTrackedStateRef.current = "FOCUSED";
    setTotalElapsedSeconds(0);
    setFocusedSeconds(0);
    setDistractedOrDrowsySeconds(0);
    setAwaySeconds(0);
    setDistractionCount(0);
  }, []);

  const persistSessionRecord = useCallback(
    (completed: boolean) => {
      const stats = statsRef.current;
      if (stats.totalElapsedSeconds <= 0) return;

      const score = Math.round(
        (stats.focusedSeconds / stats.totalElapsedSeconds) * 100
      );

      const record: SessionRecord = {
        id:
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        date: new Date().toISOString(),
        preset,
        plannedFocusMinutes,
        totalElapsedSeconds: stats.totalElapsedSeconds,
        focusedSeconds: stats.focusedSeconds,
        distractedOrDrowsySeconds: stats.distractedOrDrowsySeconds,
        awaySeconds: stats.awaySeconds,
        distractionCount: stats.distractionCount,
        focusScore: score,
        completed,
      };

      saveSession(record);
      setLastSavedNotice(`Session saved (${score}% Focus Score)`);
    },
    [preset, plannedFocusMinutes]
  );

  // Count distraction transitions while focus tracking is active
  useEffect(() => {
    if (!isTrackingActive) {
      prevTrackedStateRef.current = "FOCUSED";
      return;
    }

    const current = tracker.focusState;
    if (
      current !== prevTrackedStateRef.current &&
      (current === "DROWSY" || current === "DISTRACTED" || current === "AWAY")
    ) {
      statsRef.current.distractionCount += 1;
      setDistractionCount(statsRef.current.distractionCount);
    }
    prevTrackedStateRef.current = current;
  }, [isTrackingActive, tracker.focusState]);

  // 1-second timer loop
  useEffect(() => {
    if (!isRunning) return;

    const intervalId = window.setInterval(() => {
      if (phase === "focus") {
        const currentState = focusStateRef.current;
        statsRef.current.totalElapsedSeconds += 1;

        if (currentState === "FOCUSED") {
          statsRef.current.focusedSeconds += 1;
        } else if (currentState === "DROWSY" || currentState === "DISTRACTED") {
          statsRef.current.distractedOrDrowsySeconds += 1;
        } else {
          statsRef.current.awaySeconds += 1;
        }

        setTotalElapsedSeconds(statsRef.current.totalElapsedSeconds);
        setFocusedSeconds(statsRef.current.focusedSeconds);
        setDistractedOrDrowsySeconds(
          statsRef.current.distractedOrDrowsySeconds
        );
        setAwaySeconds(statsRef.current.awaySeconds);
      }

      const nextSeconds = secondsLeftRef.current - 1;
      if (nextSeconds <= 0) {
        if (phase === "focus") {
          persistSessionRecord(true);
          resetLiveMetrics();
          setIsRunning(false);
          setPhase("break");
          const breakSecs = plannedBreakMinutes * 60;
          secondsLeftRef.current = breakSecs;
          setSecondsLeft(breakSecs);
        } else {
          setIsRunning(false);
          setPhase("focus");
          const focusSecs = plannedFocusMinutes * 60;
          secondsLeftRef.current = focusSecs;
          setSecondsLeft(focusSecs);
        }
      } else {
        secondsLeftRef.current = nextSeconds;
        setSecondsLeft(nextSeconds);
      }
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [
    isRunning,
    phase,
    plannedBreakMinutes,
    plannedFocusMinutes,
    persistSessionRecord,
    resetLiveMetrics,
  ]);

  // Auto-dismiss saved notice after 4 seconds
  useEffect(() => {
    if (!lastSavedNotice) return;
    const timeoutId = window.setTimeout(() => setLastSavedNotice(null), 4000);
    return () => window.clearTimeout(timeoutId);
  }, [lastSavedNotice]);

  const handleSelectPreset = (nextPreset: PomodoroPreset) => {
    if (isRunning || totalElapsedSeconds > 0) return;
    setPreset(nextPreset);
    setPhase("focus");
    const mins =
      nextPreset === "Custom"
        ? Math.max(1, Math.min(180, customFocusMin || 1))
        : PRESET_CONFIG[nextPreset].focus;
    secondsLeftRef.current = mins * 60;
    setSecondsLeft(mins * 60);
  };

  const handleCustomFocusChange = (val: string) => {
    setCustomFocusInput(val);
    const parsed = Number.parseInt(val, 10);
    if (Number.isNaN(parsed)) return;
    const clamped = Math.max(1, Math.min(180, parsed));
    setCustomFocusMin(clamped);
    if (!isRunning && totalElapsedSeconds === 0 && phase === "focus") {
      secondsLeftRef.current = clamped * 60;
      setSecondsLeft(clamped * 60);
    }
  };

  const handleCustomFocusBlur = () => {
    const parsed = Number.parseInt(customFocusInput, 10);
    const clamped = Number.isNaN(parsed)
      ? 1
      : Math.max(1, Math.min(180, parsed));
    setCustomFocusMin(clamped);
    setCustomFocusInput(String(clamped));
    if (!isRunning && totalElapsedSeconds === 0 && phase === "focus") {
      secondsLeftRef.current = clamped * 60;
      setSecondsLeft(clamped * 60);
    }
  };

  const handleCustomBreakChange = (val: string) => {
    setCustomBreakInput(val);
    const parsed = Number.parseInt(val, 10);
    if (Number.isNaN(parsed)) return;
    const clamped = Math.max(1, Math.min(60, parsed));
    setCustomBreakMin(clamped);
    if (!isRunning && phase === "break") {
      secondsLeftRef.current = clamped * 60;
      setSecondsLeft(clamped * 60);
    }
  };

  const handleCustomBreakBlur = () => {
    const parsed = Number.parseInt(customBreakInput, 10);
    const clamped = Number.isNaN(parsed)
      ? 1
      : Math.max(1, Math.min(60, parsed));
    setCustomBreakMin(clamped);
    setCustomBreakInput(String(clamped));
    if (!isRunning && phase === "break") {
      secondsLeftRef.current = clamped * 60;
      setSecondsLeft(clamped * 60);
    }
  };

  const handleToggleRun = () => {
    primeAudioAlert();
    setLastSavedNotice(null);
    setIsRunning((prev) => !prev);
  };

  const handleStopAndSave = () => {
    setIsRunning(false);
    if (phase === "focus" && statsRef.current.totalElapsedSeconds > 0) {
      persistSessionRecord(false);
    }
    resetLiveMetrics();
    setPhase("focus");
    const resetSecs = plannedFocusMinutes * 60;
    secondsLeftRef.current = resetSecs;
    setSecondsLeft(resetSecs);
  };

  const handleReset = () => {
    setIsRunning(false);
    resetLiveMetrics();
    const targetSecs =
      phase === "focus" ? plannedFocusMinutes * 60 : plannedBreakMinutes * 60;
    secondsLeftRef.current = targetSecs;
    setSecondsLeft(targetSecs);
  };

  const handleSwitchPhase = (targetPhase: TimerPhase) => {
    if (isRunning || totalElapsedSeconds > 0) return;
    setPhase(targetPhase);
    const targetSecs =
      targetPhase === "focus"
        ? plannedFocusMinutes * 60
        : plannedBreakMinutes * 60;
    secondsLeftRef.current = targetSecs;
    setSecondsLeft(targetSecs);
  };

  const handleClearHistory = () => {
    clearSessions();
  };

  const liveFocusScore =
    totalElapsedSeconds > 0
      ? Math.round((focusedSeconds / totalElapsedSeconds) * 100)
      : 100;

  const badge = STATUS_BADGE_MAP[tracker.focusState];
  const canEditPresets = !isRunning && totalElapsedSeconds === 0;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Top Bar */}
      <header className="border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-100">
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-zinc-100">
                Smart Focus Companion
              </h1>
              <p className="text-xs text-zinc-500">
                Distraction-free study timer
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
              <span>
                100% Local Processing — Video Never Leaves Your Device
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsMuted((prev) => !prev)}
              aria-pressed={isMuted}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                isMuted
                  ? "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-zinc-200"
                  : "border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800"
              }`}
            >
              {isMuted ? (
                <>
                  <VolumeX className="h-3.5 w-3.5" />
                  <span>Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-3.5 w-3.5" />
                  <span>Sound On</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Pomodoro Timer & Live Focus Analytics */}
          <section className="flex flex-col justify-between rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-6 lg:col-span-7">
            <div>
              {/* Preset Selector & Phase Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1">
                  {(["25/5", "50/10", "Custom"] as PomodoroPreset[]).map(
                    (option) => {
                      const active = preset === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          disabled={!canEditPresets}
                          onClick={() => handleSelectPreset(option)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                            active
                              ? "bg-zinc-800 text-zinc-100"
                              : "text-zinc-400 hover:text-zinc-200 disabled:opacity-50"
                          }`}
                        >
                          {option === "Custom"
                            ? "Custom"
                            : `${option} ${PRESET_CONFIG[option].label}`}
                        </button>
                      );
                    }
                  )}
                </div>

                <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1">
                  <button
                    type="button"
                    disabled={!canEditPresets}
                    onClick={() => handleSwitchPhase("focus")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                      phase === "focus"
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-400 hover:text-zinc-200 disabled:opacity-50"
                    }`}
                  >
                    <BookOpen className="h-3 w-3" />
                    Focus
                  </button>
                  <button
                    type="button"
                    disabled={!canEditPresets}
                    onClick={() => handleSwitchPhase("break")}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
                      phase === "break"
                        ? "bg-zinc-800 text-zinc-100"
                        : "text-zinc-400 hover:text-zinc-200 disabled:opacity-50"
                    }`}
                  >
                    <Coffee className="h-3 w-3" />
                    Break
                  </button>
                </div>
              </div>

              {/* Custom Duration Inputs */}
              {preset === "Custom" && (
                <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-4 py-3">
                  <label className="flex items-center gap-2 text-xs text-zinc-400">
                    <span>Focus (min)</span>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      disabled={!canEditPresets}
                      value={customFocusInput}
                      onChange={(e) => handleCustomFocusChange(e.target.value)}
                      onBlur={handleCustomFocusBlur}
                      className="w-16 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none disabled:opacity-50"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-xs text-zinc-400">
                    <span>Break (min)</span>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      disabled={!canEditPresets}
                      value={customBreakInput}
                      onChange={(e) => handleCustomBreakChange(e.target.value)}
                      onBlur={handleCustomBreakBlur}
                      className="w-16 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-100 focus:border-zinc-600 focus:outline-none disabled:opacity-50"
                    />
                  </label>
                </div>
              )}

              {/* Status Pill & Timer Display */}
              <div className="mt-8 flex flex-col items-center text-center sm:mt-10">
                <div className="mb-4 flex items-center gap-2.5">
                  {isTrackingActive ? (
                    <span
                      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-xs font-medium ${badge.pillClass}`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${badge.dotClass}`}
                      />
                      {badge.label}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-950 px-3.5 py-1 text-xs font-medium text-zinc-400">
                      <span className="h-2 w-2 rounded-full bg-zinc-600" />
                      {phase === "break"
                        ? isRunning
                          ? "Break in progress"
                          : "Break ready"
                        : totalElapsedSeconds > 0
                        ? "Paused"
                        : "Ready to focus"}
                    </span>
                  )}

                  {lastSavedNotice && (
                    <span className="rounded-full border border-zinc-700 bg-zinc-800/80 px-3 py-1 text-xs text-zinc-200">
                      {lastSavedNotice}
                    </span>
                  )}
                </div>

                <div className="font-mono text-7xl font-semibold tracking-tight tabular-nums text-zinc-50 sm:text-8xl">
                  {formatClock(secondsLeft)}
                </div>
                <p className="mt-2 text-xs text-zinc-500">
                  {phase === "focus"
                    ? `${plannedFocusMinutes} minute focus block`
                    : `${plannedBreakMinutes} minute recovery break`}
                </p>

                {/* Primary Controls */}
                <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={handleToggleRun}
                    className="inline-flex min-w-[132px] items-center justify-center gap-2 rounded-xl bg-zinc-100 px-5 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200"
                  >
                    {isRunning ? (
                      <>
                        <Pause className="h-4 w-4" />
                        Pause
                      </>
                    ) : (
                      <>
                        <Play className="h-4 w-4" />
                        {totalElapsedSeconds > 0 ||
                        (phase === "break" &&
                          secondsLeft < plannedBreakMinutes * 60)
                          ? "Resume"
                          : "Start"}
                      </>
                    )}
                  </button>

                  {phase === "focus" && totalElapsedSeconds > 0 && (
                    <button
                      type="button"
                      onClick={handleStopAndSave}
                      className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800/80 px-4 py-2.5 text-sm font-medium text-zinc-100 transition-colors hover:bg-zinc-800"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Stop &amp; Save
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleReset}
                    className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5 text-sm font-medium text-zinc-300 transition-colors hover:border-zinc-700 hover:bg-zinc-900 hover:text-zinc-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                </div>
              </div>
            </div>

            {/* Live Session Analytics Strip */}
            <div className="mt-8 grid grid-cols-2 gap-3 border-t border-zinc-800/80 pt-5 sm:grid-cols-4">
              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <p className="text-[11px] font-medium text-zinc-500">
                  Focus Score
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-zinc-100">
                  {totalElapsedSeconds > 0 ? `${liveFocusScore}%` : "—"}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <p className="text-[11px] font-medium text-zinc-500">
                  Focused Time
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-300">
                  {formatClock(focusedSeconds)}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <p className="text-[11px] font-medium text-zinc-500">
                  Distracted / Drowsy
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-amber-300">
                  {formatClock(distractedOrDrowsySeconds)}
                </p>
              </div>

              <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-3">
                <p className="text-[11px] font-medium text-zinc-500">
                  Distractions
                </p>
                <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-zinc-100">
                  {distractionCount}
                  {awaySeconds > 0 && (
                    <span className="ml-1.5 text-[11px] font-normal text-zinc-500">
                      ({awaySeconds}s away)
                    </span>
                  )}
                </p>
              </div>
            </div>
          </section>

          {/* Right Column: Compact Mirrored Webcam Preview & Calibration Metrics */}
          <div className="lg:col-span-5">
            <WebcamPreviewCard
              tracker={tracker}
              isTrackingActive={isTrackingActive}
            />
          </div>
        </div>

        {/* Bottom Section: Session History & Daily Summary */}
        <SessionHistory
          sessions={sessions}
          onClearHistory={handleClearHistory}
        />
      </main>
    </div>
  );
}
