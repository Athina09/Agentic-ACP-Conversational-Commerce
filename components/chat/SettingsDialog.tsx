"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { loadClientApiKey, saveClientApiKey } from "@/lib/infrastructure/llm/keys";

type SettingsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasServerKey: boolean;
};

export function SettingsDialog({ open, onOpenChange, hasServerKey }: SettingsDialogProps) {
  const [key, setKey] = useState("");

  useEffect(() => {
    if (open) setKey(loadClientApiKey());
  }, [open]);

  function save() {
    saveClientApiKey(key);
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Gemini key</DialogTitle>
          <DialogDescription>
            Paste your Google Gemini key (AQ. or AIza). Chat uses it; say recommend for live Quick Commerce picks. It stays in this browser only.
            {hasServerKey
              ? " A server Gemini key is already set, so chat works without pasting."
              : " No server key yet — paste one for live conversational replies."}
          </DialogDescription>
        </DialogHeader>
        <Input
          type="password"
          autoComplete="off"
          placeholder="AQ...."
          value={key}
          onChange={(event) => setKey(event.target.value)}
          aria-label="Gemini API key"
        />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={save}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
