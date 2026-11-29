"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const AUDIO_SRC = "/clear-guard-intro.mp3";
const PLAYED_KEY = "clearguard-intro-played";

type AudioState = "ready" | "playing" | "paused" | "finished";

/** One-time intro voiceover with a small replay / pause / continue control. */
export function HeroAudio() {
  const audioRef = useRef<HTMLAudioElement>(null);
  const attemptedRef = useRef(false);
  const [state, setState] = useState<AudioState>("ready");

  const markPlayed = useCallback(() => {
    try {
      sessionStorage.setItem(PLAYED_KEY, "1");
    } catch {
      // Private browsing can block storage; the in-memory state still works.
    }
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onPlay = () => {
      markPlayed();
      setState("playing");
    };
    const onPause = () => {
      if (!audio.ended) setState("paused");
    };
    const onEnded = () => {
      markPlayed();
      setState("finished");
    };

    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);

    // Autoplay once per browser session. Browsers may refuse sound autoplay;
    // in that case the button stays available with its initial label.
    if (!attemptedRef.current) {
      attemptedRef.current = true;
      let alreadyPlayed = false;
      try {
        alreadyPlayed = sessionStorage.getItem(PLAYED_KEY) === "1";
      } catch {
        // Treat unavailable storage as a fresh visit.
      }
      if (!alreadyPlayed) {
        void audio.play().catch(() => {
          // No error text: the user can start it with the button.
        });
      }
    }

    return () => {
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      audio.pause();
    };
  }, [markPlayed]);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (state === "playing") {
      audio.pause();
      return;
    }
    if (state === "paused") {
      void audio.play();
      return;
    }
    audio.currentTime = 0;
    void audio.play();
  };

  const label =
    state === "playing"
      ? "Pause"
      : state === "paused"
        ? "Continue"
        : state === "finished"
          ? "Replay"
          : "Hear how it works (90 sec)";

  return (
    <>
      <button
        type="button"
        className="button button-audio"
        onClick={toggle}
        aria-label={label}
      >
        <span aria-hidden="true">{state === "playing" ? "Ⅱ" : "▶"}</span>
        {label}
      </button>
      <audio ref={audioRef} src={AUDIO_SRC} preload="auto" />
    </>
  );
}
