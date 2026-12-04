import type { SessionRecord } from "@/types/focus";

const STORAGE_KEY = "smart-focus-companion:sessions:v1";
const SESSION_EVENT = "smart-focus-sessions-updated";
const EMPTY_SESSIONS: SessionRecord[] = [];

let cachedRaw: string | null = null;
let cachedParsed: SessionRecord[] = EMPTY_SESSIONS;

export function loadSessions(): SessionRecord[] {
  if (typeof window === "undefined") return EMPTY_SESSIONS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      cachedRaw = null;
      cachedParsed = EMPTY_SESSIONS;
      return EMPTY_SESSIONS;
    }
    if (raw === cachedRaw) {
      return cachedParsed;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      cachedRaw = raw;
      cachedParsed = EMPTY_SESSIONS;
      return EMPTY_SESSIONS;
    }
    cachedRaw = raw;
    cachedParsed = parsed.filter(
      (item): item is SessionRecord =>
        typeof item === "object" &&
        item !== null &&
        typeof item.id === "string" &&
        typeof item.date === "string" &&
        typeof item.totalElapsedSeconds === "number"
    );
    return cachedParsed;
  } catch {
    return EMPTY_SESSIONS;
  }
}

export function getServerSessionsSnapshot(): SessionRecord[] {
  return EMPTY_SESSIONS;
}

export function subscribeSessions(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(SESSION_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(SESSION_EVENT, handler);
  };
}

export function saveSession(record: SessionRecord): SessionRecord[] {
  const existing = loadSessions();
  const updated = [record, ...existing].slice(0, 50);
  if (typeof window !== "undefined") {
    try {
      const serialized = JSON.stringify(updated);
      window.localStorage.setItem(STORAGE_KEY, serialized);
      cachedRaw = serialized;
      cachedParsed = updated;
      window.dispatchEvent(new Event(SESSION_EVENT));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return updated;
}

export function clearSessions(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
    cachedRaw = null;
    cachedParsed = EMPTY_SESSIONS;
    window.dispatchEvent(new Event(SESSION_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function computeDailySummary(sessions: SessionRecord[]): {
  todayFocusSeconds: number;
  todayAvgScore: number | null;
  todaySessionCount: number;
} {
  if (typeof window === "undefined" || sessions.length === 0) {
    return {
      todayFocusSeconds: 0,
      todayAvgScore: null,
      todaySessionCount: 0,
    };
  }

  const todayKey = new Date().toDateString();
  const todaysSessions = sessions.filter(
    (s) => new Date(s.date).toDateString() === todayKey
  );

  if (todaysSessions.length === 0) {
    return {
      todayFocusSeconds: 0,
      todayAvgScore: null,
      todaySessionCount: 0,
    };
  }

  const todayFocusSeconds = todaysSessions.reduce(
    (sum, s) => sum + s.focusedSeconds,
    0
  );
  const avgScore = Math.round(
    todaysSessions.reduce((sum, s) => sum + s.focusScore, 0) /
      todaysSessions.length
  );

  return {
    todayFocusSeconds,
    todayAvgScore: avgScore,
    todaySessionCount: todaysSessions.length,
  };
}

export function formatDurationCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }
  return `${seconds}s`;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
    2,
    "0"
  )}`;
}
