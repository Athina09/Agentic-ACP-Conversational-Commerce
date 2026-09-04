/**
 * Perfect Corp / YouCam — Cosmetics Room (skin analysis + makeup + jewelry try-on)
 * Docs: https://yce.perfectcorp.com (Server-to-Server / S2S API)
 *
 * Verified live against https://yce-api-01.perfectcorp.com with PERFECTCORP_API_KEY:
 *   - `Authorization: Bearer <PERFECTCORP_API_KEY>` is accepted as-is (no RSA
 *     id_token exchange needed for this key).
 *   - POST /s2s/v1.0/file/{skin-analysis|makeup} with a JSON body
 *     `{ files: [{ content_type, file_name }] }` returns a presigned S3 PUT URL
 *     per file — the photo itself is then PUT directly to that S3 URL (not sent
 *     to Perfect Corp's own endpoint), confirmed 200.
 *   - GET /s2s/v1.0/task/{kind}?task_id=... is the right polling shape (confirmed
 *     it 400s with a clean "Invalid Task Id" for a bogus id, not 404).
 *
 * STILL UNVERIFIED — the one remaining unknown:
 *   POST /s2s/v1.0/task/{kind} (task creation) expects `payload.actions` /
 *   `payload.dst_actions`, but every shape tried (string ids, arrays of ids,
 *   arrays of {id} objects) got a generic "cannot be empty" validation error.
 *   These are very likely specific effect/action IDs from Perfect Corp's own
 *   catalog for your account (e.g. a numeric id assigned to "skin analysis" or
 *   a specific foundation shade/jewelry SKU) — pull the real action ID list from
 *   your Perfect Corp dashboard/docs and set them in `SKIN_ANALYSIS_ACTION`
 *   below before this will actually complete a task.
 *
 * Flow: upload photo (JSON → presigned S3 URL → PUT) → create task → poll task.
 */

const BASE = process.env.PERFECTCORP_BASE_URL?.trim() || "https://yce-api-01.perfectcorp.com";

export function perfectCorpConfigured(): boolean {
  return Boolean(process.env.PERFECTCORP_API_KEY?.trim());
}

export class PerfectCorpError extends Error {
  code?: string;
  status: number;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "PerfectCorpError";
    this.status = status;
    this.code = code;
  }
}

function apiKey(): string {
  const key = process.env.PERFECTCORP_API_KEY?.trim();
  if (!key) {
    throw new PerfectCorpError(
      "PERFECTCORP_API_KEY is not set. Add it to .env.local — see https://yce.perfectcorp.com",
      500
    );
  }
  return key;
}

async function parseError(res: Response): Promise<PerfectCorpError> {
  let message = `Perfect Corp request failed (${res.status}).`;
  let code: string | undefined;
  try {
    const body = (await res.json()) as { message?: string; error?: string; error_code?: string };
    message = body.message || body.error || message;
    code = body.error_code;
  } catch {
    /* ignore */
  }
  return new PerfectCorpError(message, res.status, code);
}

function authHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${apiKey()}` };
}

type PresignedUpload = {
  file_id: string;
  requests: { method: string; url: string; headers?: Record<string, string> }[];
};

/** Step 1 — ask for a presigned upload slot, then PUT the photo straight to S3. */
async function uploadImage(
  kind: "skin-analysis" | "makeup",
  file: File | Blob,
  filename: string
): Promise<string> {
  const contentType = file instanceof File ? file.type || "image/jpeg" : "image/jpeg";

  const res = await fetch(`${BASE}/s2s/v1.0/file/${kind}`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ files: [{ content_type: contentType, file_name: filename }] }),
  });
  if (!res.ok) throw await parseError(res);

  const body = (await res.json()) as { result?: { files?: PresignedUpload[] } };
  const upload = body.result?.files?.[0];
  if (!upload?.file_id || !upload.requests?.[0]?.url) {
    throw new PerfectCorpError("Upload slot request succeeded but no presigned URL returned.", 502);
  }

  const putReq = upload.requests[0];
  const putRes = await fetch(putReq.url, {
    method: putReq.method || "PUT",
    headers: putReq.headers ?? { "Content-Type": contentType },
    body: file,
  });
  if (!putRes.ok) {
    throw new PerfectCorpError(`Photo upload to storage failed (${putRes.status}).`, 502);
  }

  return upload.file_id;
}

type TaskStatus = {
  status?: string;
  result?: unknown;
  error_message?: string;
};

async function pollTask(kind: "skin-analysis" | "makeup", taskId: string, opts?: { intervalMs?: number; timeoutMs?: number }) {
  const intervalMs = opts?.intervalMs ?? 2000;
  const timeoutMs = opts?.timeoutMs ?? 60_000;
  const started = Date.now();

  while (Date.now() - started < timeoutMs) {
    const res = await fetch(`${BASE}/s2s/v1.0/task/${kind}?task_id=${encodeURIComponent(taskId)}`, {
      headers: authHeaders(),
    });
    if (!res.ok) throw await parseError(res);

    const data = (await res.json()) as TaskStatus;
    const status = (data.status || "").toUpperCase();

    if (status === "SUCCESS" || status === "COMPLETED") return data.result;
    if (status === "FAILED" || status === "ERROR") {
      throw new PerfectCorpError(data.error_message || "Task failed.", 502);
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new PerfectCorpError(`Timed out waiting for ${kind} to finish.`, 504);
}

/** Env-configurable action/effect catalog IDs — Perfect Corp assigns these per
 * account, so they cannot be guessed. Set once you have them from your dashboard:
 *   PERFECTCORP_SKIN_ANALYSIS_ACTION_ID, PERFECTCORP_FOUNDATION_ACTION_ID (or
 *   pass a real shade id straight into applyFoundation), PERFECTCORP_JEWELRY_ACTION_ID. */
function requiredActionId(envVar: string, label: string): string {
  const id = process.env[envVar]?.trim();
  if (!id) {
    throw new PerfectCorpError(
      `${envVar} is not set — Perfect Corp requires a real ${label} action id from your ` +
        `dashboard (confirmed via live testing that a placeholder id is rejected). Add it to .env.local.`,
      500
    );
  }
  return id;
}

function taskCreationBody(fileId: string, actions: { id: string; intensity?: number }[]) {
  return JSON.stringify({
    request_id: 1,
    payload: {
      file_sets: { src_ids: [fileId] },
      actions,
      dst_actions: actions.map((action) => action.id),
    },
  });
}

export type SkinAnalysisResult = {
  /** Per-attribute 0-100 scores (wrinkles, spots, texture, redness, ...) — shape
   * comes straight from Perfect Corp's response; treat as a loose bag of scores. */
  scores: Record<string, number>;
  annotatedImageUrl?: string;
};

/** Full flow: upload photo → run skin analysis → return per-attribute scores. */
export async function runSkinAnalysis(personImage: File | Blob, filename = "person.jpg"): Promise<SkinAnalysisResult> {
  const actionId = requiredActionId("PERFECTCORP_SKIN_ANALYSIS_ACTION_ID", "skin analysis");
  const fileId = await uploadImage("skin-analysis", personImage, filename);

  const res = await fetch(`${BASE}/s2s/v1.0/task/skin-analysis`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: taskCreationBody(fileId, [{ id: actionId }]),
  });
  if (!res.ok) throw await parseError(res);
  const { task_id: taskId } = (await res.json()) as { task_id?: string };
  if (!taskId) throw new PerfectCorpError("Skin analysis started but no task_id returned.", 502);

  const result = (await pollTask("skin-analysis", taskId)) as {
    scores?: Record<string, number>;
    image_url?: string;
  } | undefined;

  return {
    scores: result?.scores ?? {},
    annotatedImageUrl: result?.image_url,
  };
}

export type MakeupLook = {
  /** Perfect Corp action/effect id for the look being applied — e.g. a real
   * foundation shade id or jewelry SKU id from your Perfect Corp catalog. */
  effectId: string;
  intensity?: number; // 0-1
};

/** Full flow: upload photo → apply one or more makeup/jewelry effects → result image. */
export async function applyMakeupLook(
  personImage: File | Blob,
  looks: MakeupLook[],
  filename = "person.jpg"
): Promise<{ resultImageUrl: string }> {
  const fileId = await uploadImage("makeup", personImage, filename);

  const res = await fetch(`${BASE}/s2s/v1.0/task/makeup`, {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: taskCreationBody(
      fileId,
      looks.map((look) => ({ id: look.effectId, intensity: look.intensity ?? 1 }))
    ),
  });
  if (!res.ok) throw await parseError(res);
  const { task_id: taskId } = (await res.json()) as { task_id?: string };
  if (!taskId) throw new PerfectCorpError("Makeup try-on started but no task_id returned.", 502);

  const result = (await pollTask("makeup", taskId)) as { image_url?: string } | undefined;
  if (!result?.image_url) throw new PerfectCorpError("Makeup try-on completed but no result image.", 502);
  return { resultImageUrl: result.image_url };
}

/** Convenience wrapper — foundation is just a makeup effect with a shade id. */
export function applyFoundation(personImage: File | Blob, shadeEffectId: string, intensity = 1) {
  return applyMakeupLook(personImage, [{ effectId: shadeEffectId, intensity }]);
}

/** Convenience wrapper — jewelry try-on, same task pipeline with a jewelry SKU/effect id.
 * NOTE: confirm in your Perfect Corp dashboard whether jewelry try-on is served from this
 * same "makeup" task type or a separate accessory endpoint — not something I could verify
 * without live docs access, so this assumes the former until you confirm otherwise. */
export function applyJewelry(personImage: File | Blob, jewelryEffectId: string) {
  return applyMakeupLook(personImage, [{ effectId: jewelryEffectId }]);
}
