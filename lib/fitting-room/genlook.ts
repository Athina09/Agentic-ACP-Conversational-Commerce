/**
 * Genlook Virtual Try-On API
 * Docs: https://genlook.app/docs/tryon-api/quickstart
 * Base: https://api.genlook.app/tryon/v1
 *
 * Flow: upload person photo → POST /try-on (inline product) → poll generation.
 */

const BASE = process.env.GENLOOK_BASE_URL?.trim() || "https://api.genlook.app/tryon/v1";

export function genlookConfigured(): boolean {
  return Boolean(process.env.GENLOOK_API_KEY?.trim());
}

export class GenlookError extends Error {
  code?: string;
  status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "GenlookError";
    this.status = status;
    this.code = code;
  }
}

function apiKey(): string {
  const key = process.env.GENLOOK_API_KEY?.trim();
  if (!key) {
    throw new GenlookError(
      "GENLOOK_API_KEY is not set. Add it to .env.local — see https://platform.genlook.app",
      500
    );
  }
  return key;
}

async function parseError(res: Response): Promise<GenlookError> {
  let message = `Genlook request failed (${res.status}).`;
  let code: string | undefined;
  try {
    const body = (await res.json()) as {
      message?: string;
      code?: string;
      error?: string;
      detail?: string;
    };
    message = body.message || body.error || body.detail || message;
    code = body.code;
  } catch {
    /* ignore */
  }
  return new GenlookError(message, res.status, code);
}

/** Step 1 — upload customer photo. Form field is `file` (official quickstart). */
export async function uploadPersonImage(file: File | Blob, filename = "person.jpg"): Promise<string> {
  const form = new FormData();
  form.append("file", file, filename);
  // Keep original framing for fitting-room full-length shots
  form.append("crop", "false");

  const res = await fetch(`${BASE}/images/upload`, {
    method: "POST",
    headers: { "x-api-key": apiKey() },
    body: form,
  });
  if (!res.ok) throw await parseError(res);

  const data = (await res.json()) as { imageId?: string };
  if (!data.imageId) throw new GenlookError("Upload succeeded but no imageId returned.", 502);
  return data.imageId;
}

export type GenlookProductInput = {
  externalId: string;
  title: string;
  description?: string;
  imageUrl: string;
};

/** Step 2 — start try-on with inline product + pre-uploaded person image. */
export async function startTryOn(input: {
  imageId: string;
  product: GenlookProductInput;
}): Promise<string> {
  const res = await fetch(`${BASE}/try-on`, {
    method: "POST",
    headers: {
      "x-api-key": apiKey(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      products: [
        {
          externalId: input.product.externalId,
          title: input.product.title,
          description: input.product.description ?? input.product.title,
          images: [{ source: { url: input.product.imageUrl } }],
        },
      ],
      person: { image: { source: { id: input.imageId } } },
      output: {
        watermark: false,
        aiLabel: false,
      },
    }),
  });
  if (!res.ok) throw await parseError(res);

  const data = (await res.json()) as { generationId?: string };
  if (!data.generationId) {
    throw new GenlookError("Try-on started but no generationId returned.", 502);
  }
  return data.generationId;
}

type GenerationStatus = {
  status?: string;
  resultImageUrl?: string;
  errorMessage?: string;
};

/** Step 3 — poll until COMPLETED / FAILED. */
export async function waitForGeneration(
  generationId: string,
  opts?: { intervalMs?: number; timeoutMs?: number }
): Promise<string> {
  const intervalMs = opts?.intervalMs ?? 2000;
  const timeoutMs = opts?.timeoutMs ?? 90_000;
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    const res = await fetch(`${BASE}/generations/${generationId}`, {
      headers: { "x-api-key": apiKey() },
    });
    if (!res.ok) throw await parseError(res);

    const data = (await res.json()) as GenerationStatus;
    const status = (data.status || "").toUpperCase();

    if (status === "COMPLETED") {
      if (!data.resultImageUrl) {
        throw new GenlookError("Generation completed but no resultImageUrl.", 502);
      }
      return data.resultImageUrl;
    }
    if (status === "FAILED") {
      throw new GenlookError(data.errorMessage || "Generation failed.", 502);
    }

    await new Promise((r) => setTimeout(r, intervalMs));
  }

  throw new GenlookError("Timed out waiting for Genlook generation.", 504);
}

/** Full flow used by /api/tryon. */
export async function runGenlookTryOn(input: {
  personImage: File;
  product: GenlookProductInput;
}): Promise<{ url: string; generationId: string }> {
  const imageId = await uploadPersonImage(input.personImage, input.personImage.name || "person.jpg");
  const generationId = await startTryOn({ imageId, product: input.product });
  const url = await waitForGeneration(generationId);
  return { url, generationId };
}
