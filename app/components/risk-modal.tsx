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

type VoiceMode = "browser" | "elevenlabs";
type UpgradeState = "idle" | "loading" | "ready" | "unavailable";

function browserSpeechAvailable(): boolean {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    "SpeechSynthesisUtterance" in window
  );
}

/** Warn/block dialog. The browser speaks immediately; ElevenLabs is optional. */
export function RiskModal({
  decision,
  findings,
  spokenSummary,
  onOverride,
  onDismiss,
}: RiskModalProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const upgradeControllerRef = useRef<AbortController | null>(null);
  const upgradeStateRef = useRef<UpgradeState>("idle");
  const [audioStatus, setAudioStatus] = useState("Speaking now.");
  const [voiceMode, setVoiceMode] = useState<VoiceMode>("browser");
  const [upgradeState, setUpgradeState] = useState<UpgradeState>("idle");
  const reason = plainReason(findings);
  const text = spokenSummary ?? reason;

  const stopBrowserSpeech = useCallback(() => {
    if (browserSpeechAvailable()) window.speechSynthesis.cancel();
  }, []);

  const speakWithBrowser = useCallback(() => {
    if (!text || !browserSpeechAvailable()) return false;
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.95;
    utterance.onstart = () => setAudioStatus("Speaking now.");
    utterance.onend = () => setAudioStatus("Tap Hear why to replay.");
    utterance.onerror = () => setAudioStatus("Tap Hear why to play the warning.");
    synth.speak(utterance);
    setVoiceMode("browser");
    setAudioStatus("Speaking now.");
    return true;
  }, [text]);

  const playElevenLabs = useCallback(() => {
    const audio = audioRef.current;
    if (!audio?.src) return false;
    stopBrowserSpeech();
    audio.currentTime = 0;
    void audio.play().then(
      () => {
        setVoiceMode("elevenlabs");
        setAudioStatus("ElevenLabs is speaking now.");
      },
      () => setAudioStatus("Tap Hear why to play the warning."),
    );
    return true;
  }, [stopBrowserSpeech]);

  const playWarning = useCallback(() => {
    if (voiceMode === "elevenlabs" && playElevenLabs()) return;
    if (speakWithBrowser()) return;
    if (playElevenLabs()) return;
    setAudioStatus("Spoken warning unavailable.");
  }, [playElevenLabs, speakWithBrowser, voiceMode]);

  const upgradeToElevenLabs = useCallback(async () => {
    if (
      !text ||
      upgradeStateRef.current === "loading" ||
      upgradeStateRef.current === "ready"
    ) return;
    const controller = new AbortController();
    upgradeControllerRef.current?.abort();
    upgradeControllerRef.current = controller;
    upgradeStateRef.current = "loading";
    setUpgradeState("loading");
    setAudioStatus("Preparing ElevenLabs voice…");

    try {
      const response = await fetch("/api/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error("Speech unavailable");
      const blob = await response.blob();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = URL.createObjectURL(blob);
      if (audioRef.current) audioRef.current.src = objectUrlRef.current;
      upgradeStateRef.current = "ready";
      setUpgradeState("ready");
      setVoiceMode("elevenlabs");
      playElevenLabs();
    } catch {
      if (!controller.signal.aborted) {
        upgradeStateRef.current = "unavailable";
        setUpgradeState("unavailable");
        setAudioStatus("ElevenLabs unavailable. Tap Hear why to replay.");
      }
    }
  }, [playElevenLabs, text]);

  useEffect(() => {
    if (!text) return;
    // Browser speech needs no network call, so the warning starts immediately.
    if (!speakWithBrowser()) void upgradeToElevenLabs();

    return () => {
      stopBrowserSpeech();
      upgradeControllerRef.current?.abort();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, [speakWithBrowser, stopBrowserSpeech, text, upgradeToElevenLabs]);

  const upgradeLabel =
    upgradeState === "loading"
      ? "Preparing…"
      : upgradeState === "ready"
        ? "ElevenLabs voice"
        : "Upgrade to ElevenLabs";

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
          <span aria-live="polite">{audioStatus}</span>
          <button type="button" className="hear-why" onClick={playWarning}>
            Hear why
          </button>
          <button
            type="button"
            className="hear-why"
            onClick={() => void upgradeToElevenLabs()}
            disabled={upgradeState === "loading" || upgradeState === "ready"}
          >
            {upgradeLabel}
          </button>
          <audio ref={audioRef} aria-hidden="true" />
          <small>
            Your browser speaks the warning right away. ElevenLabs is an optional
            upgrade.
          </small>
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
