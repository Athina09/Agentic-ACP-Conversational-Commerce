"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mic, MicOff } from "lucide-react";

type ChatInputProps = {
  onSend: (utterance: string) => void;
  disabled?: boolean;
};

// Typed interfaces for Web Speech API to satisfy strict ESLint rules
interface SpeechRecognitionResultItem {
  readonly transcript: string;
}

interface SpeechRecognitionResultList {
  readonly [index: number]: SpeechRecognitionResultItem;
}

interface SpeechRecognitionEvent {
  readonly results: {
    readonly [index: number]: SpeechRecognitionResultList;
    readonly length: number;
  };
}

interface SpeechRecognitionErrorEvent {
  readonly error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: (event: SpeechRecognitionEvent) => void;
  onerror: (event: SpeechRecognitionErrorEvent) => void;
  onend: () => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function ChatInput({ onSend, disabled = false }: ChatInputProps) {
  const [value, setValue] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [isSupported, setIsSupported] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);

  useEffect(() => {
    const windowObj = typeof window !== "undefined" ? (window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    }) : {};

    const SpeechRecognitionClass = windowObj.SpeechRecognition || windowObj.webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      setIsSupported(false);
      return;
    }

    try {
      const recognition = new SpeechRecognitionClass();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = "en-US";

      recognition.onresult = (event: SpeechRecognitionEvent) => {
        const transcriptArray: string[] = [];
        for (let i = 0; i < event.results.length; i++) {
          transcriptArray.push(event.results[i][0].transcript);
        }
        setValue(transcriptArray.join(""));
      };

      recognition.onerror = (event: SpeechRecognitionErrorEvent) => {
        if (event.error === "not-allowed" || event.error === "service-not-allowed") {
          setErrorMsg("Microphone access denied. Please allow microphone permissions.");
        } else if (event.error !== "no-speech") {
          setErrorMsg(`Voice recognition error: ${event.error}`);
        }
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
    } catch {
      setIsSupported(false);
    }

    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }
    };
  }, []);

  function toggleListening() {
    setErrorMsg(null);
    if (!recognitionRef.current) return;

    if (isListening) {
      recognitionRef.current.stop();
      setIsListening(false);
    } else {
      try {
        recognitionRef.current.start();
        setIsListening(true);
      } catch {
        setErrorMsg("Could not start voice recognition. Please try again.");
        setIsListening(false);
      }
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const utterance = value.trim();
    if (!utterance || disabled) return;

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setIsListening(false);
    }

    onSend(utterance);
    setValue("");
    setErrorMsg(null);
  }

  return (
    <div className="w-full">
      <form className="flex items-center gap-2" onSubmit={handleSubmit}>
        <div className="relative flex-1 flex items-center">
          <Input
            type="text"
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder="Search kurtas, formals, monsoon gear…"
            disabled={disabled}
            aria-label="Search for a product"
            className="pr-10"
          />
          {isSupported ? (
            <button
              type="button"
              onClick={toggleListening}
              disabled={disabled}
              title={isListening ? "Stop listening" : "Search by voice"}
              aria-label={isListening ? "Stop listening" : "Search by voice"}
              className={`absolute right-2 p-1.5 rounded-full transition-all duration-200 focus:outline-none ${
                isListening
                  ? "bg-red-500/20 text-red-500 animate-pulse border border-red-500/50"
                  : "text-muted-foreground hover:text-foreground hover:bg-accent"
              }`}
            >
              {isListening ? (
                <MicOff className="h-4 w-4" />
              ) : (
                <Mic className="h-4 w-4" />
              )}
            </button>
          ) : (
            <span
              title="Voice search not supported in this browser"
              className="absolute right-2 p-1.5 text-muted-foreground/40 cursor-not-allowed"
            >
              <MicOff className="h-4 w-4" />
            </span>
          )}
        </div>
        <Button type="submit" disabled={disabled || value.trim() === ""}>
          Find
        </Button>
      </form>
      {errorMsg && (
        <p className="text-xs text-red-500 mt-1 pl-1" role="alert">
          {errorMsg}
        </p>
      )}
    </div>
  );
}
