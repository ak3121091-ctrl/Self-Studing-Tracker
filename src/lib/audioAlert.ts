"use client";

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioContext || sharedAudioContext.state === "closed") {
    sharedAudioContext = new AudioCtx();
  }
  if (sharedAudioContext.state === "suspended") {
    void sharedAudioContext.resume().catch(() => {});
  }
  return sharedAudioContext;
}

/**
 * Unlocks/initializes the AudioContext inside a user gesture (e.g. clicking Start)
 * so subsequent focus alert chimes are never blocked by browser autoplay policy.
 */
export function primeAudioAlert(): void {
  getAudioContext();
}

/**
 * Plays a gentle, non-jarring two-note synthesized sine chime via the Web Audio API.
 * Uses soft exponential envelopes so it notifies without startling the user.
 */
export function playFocusAlertChime(variant: "DROWSY" | "DISTRACTED"): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const frequencies = variant === "DROWSY" ? [440, 523.25] : [392, 493.88];

  frequencies.forEach((freq, index) => {
    const startTime = now + index * 0.16;
    const duration = 0.28;

    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(freq, startTime);

    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.exponentialRampToValueAtTime(0.075, startTime + 0.035);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.02);
  });
}
