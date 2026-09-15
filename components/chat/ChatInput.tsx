"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowUp, Mic, Square, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";

type ChatInputProps = {
  onSend: (utterance: string) => void;
  disabled?: boolean;
  speakReplies?: boolean;
  onToggleSpeak?: () => void;
  placeholder?: string;
};

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>>; length?: number }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function ChatInput({
  onSend,
  disabled = false,
  speakReplies = false,
  onToggleSpeak,
  placeholder = "Message ACP",
}: ChatInputProps) {
  const [value, setValue] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState("");
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        /* ignore */
      }
    };
  }, []);

  const wasBusy = useRef(disabled);
  useEffect(() => {
    if (wasBusy.current && !disabled) {
      areaRef.current?.focus();
    }
    wasBusy.current = disabled;
  }, [disabled]);

  function submit() {
    const utterance = value.trim();
    if (!utterance || disabled) return;
    if (listening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        /* ignore */
      }
      setListening(false);
    }
    onSend(utterance);
    setValue("");
    if (areaRef.current) areaRef.current.style.height = "auto";
    requestAnimationFrame(() => areaRef.current?.focus());
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit();
  }

  function toggleMic() {
    if (disabled) return;
    const SpeechRecognition =
      typeof window !== "undefined"
        ? (
            window as Window & {
              SpeechRecognition?: new () => SpeechRecognitionInstance;
              webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
            }
          ).SpeechRecognition ||
          (window as Window & { webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
            .webkitSpeechRecognition
        : undefined;
    setVoiceError("");
    if (!SpeechRecognition) {
      setVoiceError("Voice input is unavailable in this browser. You can type your request below.");
      return;
    }
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        /* ignore */
      }
      setListening(false);
      return;
    }
    const recognition = new SpeechRecognition();
    // Default to "en-IN" (Indian English): handles Indian accents and transcribes
    // Latin-script Hinglish/Tanglish code-mixed spoken requests accurately across Chrome/Safari.
    // For pure Devanagari or Tamil speech transcription, "hi-IN" or "ta-IN" can be configured.
    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) {
        setValue(transcript);
        areaRef.current?.focus();
      }
    };
    recognition.onerror = (event) => {
      setListening(false);
      setVoiceError(event.error === "not-allowed" ? "Microphone access was denied. Allow it in your browser settings or type your request." : "Could not hear you. Please try again or type your request.");
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="chat-composer relative z-20 mx-auto w-full max-w-3xl shrink-0 bg-white px-4 pb-3 pt-1"
    >
      <div className="pointer-events-none absolute inset-x-4 -top-8 h-8 bg-gradient-to-t from-white to-transparent" />
      {voiceError ? <p role="status" className="mb-2 px-2 text-xs text-muted-foreground">{voiceError}</p> : null}
      <div className="flex items-end gap-1 rounded-[28px] bg-[#f4f4f4] px-2 py-2">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="mb-0.5 h-9 w-9 shrink-0 rounded-full text-foreground/70 hover:bg-black/5"
          disabled={disabled}
          aria-label={listening ? "Stop listening" : "Voice"}
          onClick={toggleMic}
        >
          {listening ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </Button>
        <textarea
          ref={areaRef}
          rows={1}
          value={value}
          placeholder={listening ? "Listening…" : disabled ? "One sec…" : placeholder}
          aria-label="Message"
          className="max-h-36 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-base leading-6 outline-none placeholder:text-[#8e8ea0]"
          onChange={(event) => {
            setValue(event.target.value);
            event.target.style.height = "auto";
            event.target.style.height = `${event.target.scrollHeight}px`;
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
        />
        {onToggleSpeak ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="mb-0.5 h-9 w-9 shrink-0 rounded-full text-foreground/70 hover:bg-black/5"
            aria-label={speakReplies ? "Mute" : "Speak replies"}
            onClick={onToggleSpeak}
          >
            {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </Button>
        ) : null}
        {disabled ? (
          <div
            className="mb-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-black/10"
            aria-label="Thinking"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-foreground/50 animate-pulse" />
          </div>
        ) : (
          <Button
            type="submit"
            size="icon"
            className="mb-0.5 h-8 w-8 shrink-0 rounded-full bg-black text-white hover:bg-black/85 disabled:bg-[#d9d9e3] disabled:text-white"
            disabled={value.trim() === ""}
            aria-label="Send"
          >
            <ArrowUp className="h-4 w-4" />
          </Button>
        )}
      </div>
      <p className="mt-2 text-center text-[11px] text-muted-foreground">Check price and availability with the seller before buying.</p>
    </form>
  );
}
