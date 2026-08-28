"use client";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-white p-6 text-center">
      <p className="text-lg font-semibold text-foreground">Something went wrong</p>
      <p className="max-w-md text-sm text-muted-foreground">
        {error.message || "The chat UI crashed while loading."}
      </p>
      <button
        type="button"
        className="rounded-lg bg-foreground px-4 py-2 text-sm text-background"
        onClick={() => reset()}
      >
        Try again
      </button>
    </div>
  );
}
