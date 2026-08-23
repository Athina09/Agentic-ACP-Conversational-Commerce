"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
<<<<<<< HEAD
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mic, MicOff } from "lucide-react";
=======
import { ArrowUp, Mic, Square, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
>>>>>>> 87a37ec (Turn the shop into a ChatGPT-style conversational agent.)

type ChatInputProps = {
  onSend: (utterance: string) => void;
  disabled?: boolean;
  speakReplies?: boolean;
  onToggleSpeak?: () => void;
};

<<<<<<< HEAD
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
=======
type SpeechRec = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};
>>>>>>> 87a37ec (Turn the shop into a ChatGPT-style conversational agent.)

export function ChatInput({
  onSend,
  disabled = false,
  speakReplies = false,
  onToggleSpeak,
}: ChatInputProps) {
  const [value, setValue] = useState("");
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<SpeechRec | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  function submit() {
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
<<<<<<< HEAD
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
=======
    if (areaRef.current) areaRef.current.style.height = "auto";
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit();
  }

  function toggleMic() {
    if (disabled) return;
    const SpeechRecognition =
      typeof window !== "undefined"
        ? (window as Window & {
            SpeechRecognition?: new () => SpeechRec;
            webkitSpeechRecognition?: new () => SpeechRec;
          }).SpeechRecognition ||
          (window as Window & { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition
        : undefined;
    if (!SpeechRecognition) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "en-IN";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (transcript) {
        setValue("");
        onSend(transcript);
      }
    };
    recognition.onerror = () => setListening(false);
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-3xl px-4 pb-4 pt-2">
      <div className="flex items-end gap-2 rounded-[28px] border border-border bg-card px-3 py-2 shadow-sm">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="mb-0.5 h-9 w-9 shrink-0 rounded-full"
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
          disabled={disabled}
          placeholder={listening ? "Listening…" : "Message ACP"}
          aria-label="Message"
          className="max-h-36 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-[15px] leading-6 outline-none placeholder:text-muted-foreground"
          onChange={(event) => {
            setValue(event.target.value);
            event.target.style.height = "auto";
            event.target.style.height = `${event.target.scrollHeight}px`;
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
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
            className="mb-0.5 h-9 w-9 shrink-0 rounded-full"
            aria-label={speakReplies ? "Mute" : "Speak replies"}
            onClick={onToggleSpeak}
          >
            {speakReplies ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </Button>
        ) : null}
        <Button
          type="submit"
          size="icon"
          className="mb-0.5 h-9 w-9 shrink-0 rounded-full"
          disabled={disabled || value.trim() === ""}
          aria-label="Send"
        >
          <ArrowUp className="h-4 w-4" />
        </Button>
      </div>
    </form>
>>>>>>> 87a37ec (Turn the shop into a ChatGPT-style conversational agent.)
  );
}
