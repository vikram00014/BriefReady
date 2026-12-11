import { readRequestBody } from "@/lib/ai/requestBody";
import { NextResponse } from "next/server";
import { ProviderError } from "@/lib/ai/gemini";
import { runClarifyPipeline } from "@/lib/ai/pipeline";
import { reserveOperationSlot } from "@/lib/ai/quota";
import {
  type ApiErrorEnvelope,
  ClarifyRequestSchema,

} from "@/lib/schemas/briefready";
import { createId } from "@/lib/utils";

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
  const requestId = createId("clr");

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
      message: "Unable to read clarification request body.",
      allowManualFallback: false,
    });
  }

  if (rawText === null) {
    return errorResponse(413, {
      ok: false,
      requestId,
      code: "PAYLOAD_TOO_LARGE",
      message: "Clarification payload exceeds 64 KiB.",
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
      message: "Clarification payload must be valid JSON.",
      allowManualFallback: false,
    });
  }

  const parsed = ClarifyRequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, {
      ok: false,
      requestId,
      code: "INVALID_INPUT",
      message: parsed.error.issues[0]?.message ?? "Invalid clarification payload.",
      allowManualFallback: false,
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
    const proposal = await runClarifyPipeline(parsed.data, undefined, request.signal);
    console.info(
      JSON.stringify({
        event: "clarify_ok",
        requestId,
        mode: parsed.data.mode,
        addedClaims: proposal.addedClaims.length,
        resolved: proposal.resolvedIssueIds.length,
        scopeAlert: Boolean(proposal.scopeAlert),
        latencyMs: proposal.latencyMs,
      })
    );
    return NextResponse.json({ ok: true, requestId, proposal }, { status: 200 });
  } catch (err) {
    if (err instanceof ProviderError) {
      const httpStatus =
        err.code === "RATE_LIMITED"
          ? 429
          : err.code === "TIMEOUT"
            ? 504
            : err.code === "SAFETY_BLOCK"
              ? 422
              : 503;

      return errorResponse(httpStatus, {
        ok: false,
        requestId,
        code: err.code === "MALFORMED_OUTPUT" ? "PROVIDER_UNAVAILABLE" : err.code,
        message: err.message,
        retryAfterSeconds: err.retryAfterSeconds,
        allowManualFallback: err.code !== "SAFETY_BLOCK",
      });
    }

    return errorResponse(503, {
      ok: false,
      requestId,
      code: "PROVIDER_UNAVAILABLE",
      message: "Could not evaluate clarification via AI. You can still apply it manually with clear attribution.",
      allowManualFallback: true,
    });
  } finally {
    slot.release();
  }
}
