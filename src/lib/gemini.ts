import type { GoogleGenAI } from "@google/genai";

const PRIMARY_MODEL = "gemini-helium";
const FALLBACK_MODEL = "gemini-3.5-flash-lite";

// If the primary model hits a daily/rate-limit cap, temporarily route to fallback
// so subsequent requests remain fast instead of failing first on every turn.
let primaryCooldownUntil = 0;

function extractErrorDetails(err: unknown): {
  status: number;
  message: string;
  isRateLimit: boolean;
  isDailyQuota: boolean;
  isTransient: boolean;
} {
  const e = err as {
    status?: number;
    statusCode?: number;
    message?: string;
    body?: string;
    error?: { error?: { message?: string; code?: string }; message?: string; code?: string };
  };

  const status =
    typeof e?.status === "number"
      ? e.status
      : typeof e?.statusCode === "number"
        ? e.statusCode
        : 500;

  const rawMsg =
    e?.error?.error?.message ||
    e?.error?.message ||
    e?.message ||
    "Something went wrong while processing your request.";

  const rawBody = typeof e?.body === "string" ? e.body : "";
  const combined = `${rawMsg} ${rawBody}`.toLowerCase();

  const isRateLimit =
    status === 429 ||
    combined.includes("resource_exhausted") ||
    combined.includes("rate limit") ||
    combined.includes("too_many_requests");

  const isDailyQuota =
    isRateLimit &&
    (combined.includes("per day") || combined.includes("free tier") || combined.includes("quota"));

  const isTransient = status === 502 || status === 503 || status === 504;

  return {
    status,
    message: rawMsg,
    isRateLimit,
    isDailyQuota,
    isTransient,
  };
}

export function getSafeAiError(err: unknown): { status: number; message: string; logLine: string } {
  const d = extractErrorDetails(err);
  if (
    d.message.includes("API_KEY_INVALID") ||
    d.message.includes("PERMISSION_DENIED") ||
    d.status === 403
  ) {
    return {
      status: 403,
      message: "Service is temporarily unavailable. Please try again later.",
      logLine: `[${d.status}] auth/permission error`,
    };
  }
  if (d.isRateLimit) {
    return {
      status: 429,
      message: "Too many requests right now. Please try again in a moment.",
      logLine: `[429] rate limit exceeded`,
    };
  }
  return {
    status: d.status >= 400 && d.status < 600 ? d.status : 500,
    message: d.message.slice(0, 260),
    logLine: `[${d.status}] ${d.message.replace(/\s+/g, " ").slice(0, 200)}`,
  };
}

interface NonStreamInteractionParams {
  model?: string;
  input: string;
  system_instruction?: string;
  generation_config?: { thinking_level?: "minimal" | "low" | "medium" | "high" | "xhigh" };
  store?: boolean;
  response_format?: {
    type: "text";
    mime_type?: "application/json" | "text/plain";
    schema?: Record<string, unknown>;
  };
}

interface NonStreamInteractionResult {
  output_text?: string;
}

export async function createInteractionWithFallback(
  ai: GoogleGenAI,
  params: NonStreamInteractionParams,
): Promise<NonStreamInteractionResult> {
  const requestedModel = params.model || PRIMARY_MODEL;
  const now = Date.now();
  const shouldSkipPrimary = requestedModel === PRIMARY_MODEL && now < primaryCooldownUntil;
  const firstModel = shouldSkipPrimary ? FALLBACK_MODEL : requestedModel;

  const invoke = (model: string) =>
    ai.interactions.create({
      ...params,
      model,
      stream: false,
    } as Parameters<GoogleGenAI["interactions"]["create"]>[0]) as Promise<NonStreamInteractionResult>;

  try {
    return await invoke(firstModel);
  } catch (err) {
    const info = extractErrorDetails(err);
    if (firstModel !== FALLBACK_MODEL && (info.isRateLimit || info.isTransient)) {
      if (info.isDailyQuota) {
        primaryCooldownUntil = Date.now() + 10 * 60 * 1000; // 10 min cooldown
      } else if (info.isRateLimit) {
        primaryCooldownUntil = Date.now() + 60 * 1000; // 1 min cooldown
      }
      return await invoke(FALLBACK_MODEL);
    }
    throw err;
  }
}
