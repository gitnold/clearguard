"use client";

import { useEffect, useRef, useState } from "react";
import type { Decision, Finding } from "@/app/lib/types";

interface RiskModalProps {
  decision: Decision;
  findings: Finding[];
  spokenSummary?: string;
  onOverride?: () => void;
  onDismiss: () => void;
}

/** Warn/block dialog. Plays ElevenLabs automatically and gates warn overrides. */
export function RiskModal({
  decision,
  findings,
  spokenSummary,
  onOverride,
  onDismiss,
}: RiskModalProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [audioStatus, setAudioStatus] = useState("Speaking the warning…");
  const top = [...findings].sort((a, b) => {
    const rank = { low: 0, medium: 1, high: 2, critical: 3 } as const;
    return rank[b.severity] - rank[a.severity];
  })[0];

  useEffect(() => {
    let cancelled = false;
    let objectUrl: string | null = null;
    const text = spokenSummary ?? top?.message;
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
        void audioRef.current.play().then(
          () => setAudioStatus("Spoken warning playing"),
          () => setAudioStatus("Play the spoken warning below"),
        );
      })
      .catch(() => {
        if (!cancelled) setAudioStatus("Spoken warning unavailable");
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [spokenSummary, top?.message]);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onDismiss}>
      <section
        className={`risk-modal ${decision}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="risk-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <span className="card-kicker">CLEARGUARD RISK REVIEW</span>
        <h3 id="risk-modal-title">
          {decision === "block" ? "This payment is blocked" : "Review before you pay"}
        </h3>
        <p>{spokenSummary ?? top?.message ?? "ClearGuard found a policy issue."}</p>
        <ul className="risk-modal-findings">
          {findings.map((finding) => (
            <li key={`${finding.code}-${finding.message}`}>
              <span className={`finding-code ${finding.severity}`}>{finding.code}</span>
              {finding.message}
            </li>
          ))}
        </ul>
        <div className="audio-status">
          <span className="status-dot" />
          {audioStatus}
          <audio ref={audioRef} controls aria-label="Spoken risk warning" />
        </div>
        <div className="risk-modal-actions">
          <button className="button button-secondary" onClick={onDismiss}>
            Cancel
          </button>
          {decision === "warn" && onOverride && (
            <button className="button button-confirm" onClick={onOverride}>
              I understand, continue
            </button>
          )}
        </div>
        {decision === "block" && (
          <p className="risk-modal-note">Blocked transactions cannot be overridden.</p>
        )}
      </section>
    </div>
  );
}
