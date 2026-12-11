import { readRequestBody } from "@/lib/ai/requestBody";
import { NextResponse } from "next/server";
import { ProviderError } from "@/lib/ai/gemini";
import { isExcessivelyRepetitive, runAnalyzePipeline } from "@/lib/ai/pipeline";
import { reserveOperationSlot } from "@/lib/ai/quota";
import {
  AnalyzeRequestSchema,
  type ApiErrorEnvelope,

} from "@/lib/schemas/briefready";
import { createId } from "@/lib/utils";

// Ensure Vercel Hobby Fluid Compute supports our 25s application deadline without 10s premature cutoff
export const maxDuration = 45;

function errorResponse(status: number, envelope: ApiErrorEnvelope) {
  return NextResponse.json(envelope, {
    status,
    headers: envelope.retryAfterSeconds
      ? { "Retry-After": String(envelope.retryAfterSeconds) }
      : undefined,
  });
}

export async function POST(request: Request) {
  const requestId = createId("req");

  // Basic Content-Length & JSON body size guard before allocating or hitting provider
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) {
    return errorResponse(403, { ok: false, requestId, code: "INVALID_INPUT", message: "Cross-origin requests are disabled.", allowManualFallback: true });
  }
  if (request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") {
    return errorResponse(415, { ok: false, requestId, code: "INVALID_INPUT", message: "Send a JSON request.", allowManualFallback: false });
  }

  let rawText: string | null;
  try {
    rawText = await readRequestBody(request);
  } catch {
    return errorResponse(400, {
      ok: false,
      requestId,
      code: "INVALID_INPUT",
      message: "Unable to read request body.",
      allowManualFallback: false,
    });
  }

  if (rawText === null) {
    return errorResponse(413, {
      ok: false,
      requestId,
      code: "PAYLOAD_TOO_LARGE",
      message: "Request body exceeds 64 KiB limit.",
      allowManualFallback: true,
    });
  }

  let body: unknown;
  try {
    body = JSON.parse(rawText);
  } catch {
    return errorResponse(400, {
      ok: false,
      requestId,
      code: "INVALID_INPUT",
      message: "Request must be valid JSON.",
      allowManualFallback: false,
    });
  }

  const parsed = AnalyzeRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, {
      ok: false,
      requestId,
      code: "INVALID_INPUT",
      message: parsed.error.issues[0]?.message ?? "Invalid analysis request.",
      allowManualFallback: false,
    });
  }

  if (isExcessivelyRepetitive(parsed.data.redactedText)) {
    return errorResponse(400, {
      ok: false,
      requestId,
      code: "INVALID_INPUT",
      message:
        "The pasted text appears overly repetitive or invalid as a project request. Revise the text or switch to Manual Review.",
      allowManualFallback: true,
    });
  }

  const clientKey =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "local-client";

  const slot = reserveOperationSlot(clientKey);
  if (!slot.allowed) {
    return errorResponse(429, {
      ok: false,
      requestId,
      code: "RATE_LIMITED",
      message: slot.reason ?? "Rate limit reached.",
      retryAfterSeconds: slot.retryAfterSeconds,
      allowManualFallback: true,
    });
  }

  try {
    const result = await runAnalyzePipeline(parsed.data, requestId, undefined, request.signal);
    // Log metadata only — NEVER log client message content
    console.info(
      JSON.stringify({
        event: "analyze_ok",
        requestId,
        model: result.revision.metadata?.extractionModel,
        verified: result.revision.metadata?.verificationAvailable,
        claims: result.revision.claims.length,
        issues: result.revision.issues.length,
        latencyMs: result.revision.metadata?.latencyMs,
      })
    );
    return NextResponse.json({ ok: true, requestId, revision: result.revision }, { status: 200 });
  } catch (err) {
    if (err instanceof ProviderError) {
      const httpStatus =
        err.code === "RATE_LIMITED"
          ? 429
          : err.code === "TIMEOUT"
            ? 504
            : err.code === "SAFETY_BLOCK"
              ? 422
              : err.code === "AUTH_ERROR"
                ? 503
                : 503;

      console.warn(
        JSON.stringify({
          event: "analyze_provider_error",
          requestId,
          code: err.code,
          httpStatus,
        })
      );

      return errorResponse(httpStatus, {
        ok: false,
        requestId,
        code: err.code === "MALFORMED_OUTPUT" ? "PROVIDER_UNAVAILABLE" : err.code,
        message: err.message,
        retryAfterSeconds: err.retryAfterSeconds,
        allowManualFallback: err.code !== "SAFETY_BLOCK",
      });
    }

    console.error(JSON.stringify({ event: "analyze_unexpected_error", requestId }));
    return errorResponse(503, {
      ok: false,
      requestId,
      code: "PROVIDER_UNAVAILABLE",
      message: "Analysis could not be completed. Your input is preserved — retry or continue in Manual Review.",
      allowManualFallback: true,
    });
  } finally {
    slot.release();
  }
}
