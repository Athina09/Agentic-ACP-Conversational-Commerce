"use client";

import { FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ChatInputProps = {
  onSend: (utterance: string) => void;
  disabled?: boolean;
};

export function ChatInput({ onSend, disabled = false }: ChatInputProps) {
  const [value, setValue] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const utterance = value.trim();
    if (!utterance || disabled) return;
    onSend(utterance);
    setValue("");
  }

  return (
    <form className="flex items-center gap-2" onSubmit={handleSubmit}>
      <Input
        type="text"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="Search kurtas, formals, monsoon gear…"
        disabled={disabled}
        aria-label="Search for a product"
      />
      <Button type="submit" disabled={disabled || value.trim() === ""}>
        Find
      </Button>
    </form>
  );
}
