import { NextResponse } from "next/server";
import { ProviderError } from "@/lib/ai/gemini";
import { runClarifyPipeline } from "@/lib/ai/pipeline";
import { reserveOperationSlot } from "@/lib/ai/quota";
import {
  type ApiErrorEnvelope,
  ClarifyRequestSchema,
  MAX_JSON_BODY_BYTES,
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

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > MAX_JSON_BODY_BYTES) {
    return errorResponse(413, {
      ok: false,
      requestId,
      code: "PAYLOAD_TOO_LARGE",
      message: "Clarification payload exceeds 64 KiB.",
      allowManualFallback: true,
    });
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return errorResponse(400, {
      ok: false,
      requestId,
      code: "INVALID_INPUT",
      message: "Unable to read clarification request body.",
      allowManualFallback: false,
    });
  }

  if (Buffer.byteLength(rawText, "utf8") > MAX_JSON_BODY_BYTES) {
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
    const proposal = await runClarifyPipeline(parsed.data);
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
