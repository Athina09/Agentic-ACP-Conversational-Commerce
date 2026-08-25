"use client";

import { useRef, useState } from "react";
import { speakText, stopSpeaking } from "@/lib/infrastructure/browser/speech";

export function useSpeech() {
  const [speakReplies, setSpeakReplies] = useState(false);
  const speakNext = useRef(false);

  function arm() {
    speakNext.current = speakReplies;
  }

  function maybeSpeak(text?: string) {
    if (speakReplies && speakNext.current && text) {
      speakText(text);
      speakNext.current = false;
    }
  }

  function toggle() {
    const next = !speakReplies;
    setSpeakReplies(next);
    if (!next) stopSpeaking();
  }

  return { speakReplies, arm, maybeSpeak, toggle, stop: stopSpeaking };
}
