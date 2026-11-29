"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { plainReason } from "@/app/lib/findingCopy";
import type { Decision, Finding } from "@/app/lib/types";

interface RiskModalProps {
  decision: Decision;
  findings: Finding[];
  spokenSummary?: string;
  onOverride?: () => void;
  onDismiss: () => void;
}

/** Warn/block dialog. ElevenLabs speaks the reason; Hear why replays it. */
export function RiskModal({
  decision,
  findings,
  spokenSummary,
  onOverride,
  onDismiss,
}: RiskModalProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [audioStatus, setAudioStatus] = useState("Preparing the spoken warning…");
  const reason = plainReason(findings);

  const playWarning = useCallback(() => {
    const audio = audioRef.current;
    if (!audio?.src) {
      setAudioStatus("Preparing the spoken warning…");
      return;
    }
    audio.currentTime = 0;
    void audio.play().then(
      () => setAudioStatus("ElevenLabs is speaking now."),
      () => setAudioStatus("Tap Hear why to play the warning."),
    );
  }, []);

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    const text = spokenSummary ?? reason;
    if (!text) return;

    const controller = new AbortController();
    void fetch("/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("Speech unavailable");
        return response.blob();
      })
      .then((blob) => {
        if (cancelled || !audioRef.current) return;
        objectUrl = URL.createObjectURL(blob);
        audioRef.current.src = objectUrl;
        playWarning();
      })
      .catch(() => {
        if (!cancelled) setAudioStatus("Spoken warning unavailable.");
      });

    return () => {
      cancelled = true;
      controller.abort();
      audioRef.current?.pause();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [spokenSummary, reason, playWarning]);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onDismiss}>
      <section
        className={`risk-modal ${decision}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="risk-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <span className="card-kicker">Safety check</span>
        <h3 id="risk-modal-title">
          {decision === "block"
            ? "We stopped this payment."
            : "Check this before you pay."}
        </h3>
        <p>{reason}</p>
        <div className="audio-status">
          <span className="status-dot" />
          <span>{audioStatus}</span>
          <button type="button" className="hear-why" onClick={playWarning}>
            Hear why
          </button>
          <audio ref={audioRef} aria-hidden="true" />
          <small>ElevenLabs speaks the warning out loud in plain language.</small>
        </div>
        <div className="risk-modal-actions">
          <button className="button button-secondary" onClick={onDismiss}>
            {decision === "block" ? "Done" : "Cancel"}
          </button>
          {decision === "warn" && onOverride && (
            <button className="button button-confirm" onClick={onOverride}>
              Continue anyway
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
