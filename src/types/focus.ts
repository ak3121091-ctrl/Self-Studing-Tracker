export type FocusState = "FOCUSED" | "DROWSY" | "DISTRACTED" | "AWAY";

export type PomodoroPreset = "25/5" | "50/10" | "Custom";

export type TimerPhase = "focus" | "break";

export interface FocusMetrics {
  eyeBlinkAvg: number;
  eyeBlinkLeft: number;
  eyeBlinkRight: number;
  yaw: number;
  pitch: number;
  faceDetected: boolean;
}

export interface SessionRecord {
  id: string;
  date: string; // ISO date string
  preset: PomodoroPreset;
  plannedFocusMinutes: number;
  totalElapsedSeconds: number;
  focusedSeconds: number;
  distractedOrDrowsySeconds: number;
  awaySeconds: number;
  distractionCount: number;
  focusScore: number; // 0 - 100
  completed: boolean;
}
