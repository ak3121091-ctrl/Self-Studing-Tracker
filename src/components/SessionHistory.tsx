"use client";

import { Trash2, Clock, Target, Calendar } from "lucide-react";
import type { SessionRecord } from "@/types/focus";
import {
  computeDailySummary,
  formatDurationCompact,
} from "@/lib/sessionStorage";

interface SessionHistoryProps {
  sessions: SessionRecord[];
  onClearHistory: () => void;
}

export function SessionHistory({
  sessions,
  onClearHistory,
}: SessionHistoryProps) {
  const { todayFocusSeconds, todayAvgScore, todaySessionCount } =
    computeDailySummary(sessions);

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/60 p-5 sm:p-6">
      <div className="flex flex-col gap-4 border-b border-zinc-800/80 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-zinc-100">
            Recent Study Sessions
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Stored locally in your browser via localStorage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-1.5">
            <Clock className="h-3.5 w-3.5 text-zinc-400" />
            <span className="text-xs text-zinc-400">Today&apos;s Focus:</span>
            <span className="font-mono text-xs font-semibold tabular-nums text-zinc-100">
              {formatDurationCompact(todayFocusSeconds)}
            </span>
          </div>

          <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/90 px-3 py-1.5">
            <Target className="h-3.5 w-3.5 text-zinc-400" />
            <span className="text-xs text-zinc-400">Today&apos;s Avg:</span>
            <span className="font-mono text-xs font-semibold tabular-nums text-zinc-100">
              {todayAvgScore !== null ? `${todayAvgScore}%` : "—"}
            </span>
            {todaySessionCount > 0 && (
              <span className="text-[11px] text-zinc-500">
                ({todaySessionCount})
              </span>
            )}
          </div>

          {sessions.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-400 transition-colors hover:border-zinc-700 hover:text-zinc-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {sessions.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <Calendar className="mb-2.5 h-6 w-6 text-zinc-600" />
          <p className="text-sm font-medium text-zinc-300">
            No study sessions recorded yet
          </p>
          <p className="mt-1 max-w-sm text-xs text-zinc-500">
            Complete a Pomodoro block or click Stop &amp; Save during a session
            to track your daily focus time and Focus Score.
          </p>
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-800/80 text-zinc-500">
                <th className="pb-2.5 font-medium">When</th>
                <th className="pb-2.5 font-medium">Preset</th>
                <th className="pb-2.5 font-medium">Duration</th>
                <th className="pb-2.5 font-medium">Focused</th>
                <th className="pb-2.5 font-medium">Distractions</th>
                <th className="pb-2.5 text-right font-medium">Focus Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {sessions.map((session) => {
                const dateObj = new Date(session.date);
                const formattedDate = dateObj.toLocaleDateString(undefined, {
                  month: "short",
                  day: "numeric",
                });
                const formattedTime = dateObj.toLocaleTimeString(undefined, {
                  hour: "2-digit",
                  minute: "2-digit",
                });

                const scoreTone =
                  session.focusScore >= 85
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                    : session.focusScore >= 65
                    ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-300";

                return (
                  <tr key={session.id} className="text-zinc-300">
                    <td className="py-3 pr-4">
                      <span className="font-medium text-zinc-200">
                        {formattedDate}
                      </span>{" "}
                      <span className="text-zinc-500">{formattedTime}</span>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                        {session.preset} ({session.plannedFocusMinutes}m)
                      </span>
                      {!session.completed && (
                        <span className="ml-1.5 text-[11px] text-zinc-500">
                          ended early
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-zinc-300">
                      {formatDurationCompact(session.totalElapsedSeconds)}
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-zinc-300">
                      {formatDurationCompact(session.focusedSeconds)}
                    </td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-zinc-400">
                      {session.distractionCount}
                    </td>
                    <td className="py-3 text-right">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${scoreTone}`}
                      >
                        {session.focusScore}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
