"use client";

import { useEffect, useState } from "react";
import { fetchServerKeyStatus } from "@/lib/client/chat-api";

export function useServerLlmKey() {
  const [hasServerKey, setHasServerKey] = useState(false);

  useEffect(() => {
    fetchServerKeyStatus()
      .then(setHasServerKey)
      .catch(() => setHasServerKey(false));
  }, []);

  return hasServerKey;
}
