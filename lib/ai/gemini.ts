import { GoogleGenAI } from "@google/genai";
import { z } from "zod";

export const OPERATION_DEADLINE_MS = 25_000;
export const MAX_PROVIDER_ATTEMPTS = 3;

export const DEFAULT_PRIMARY_MODEL = process.env.GEMINI_PRIMARY_MODEL || "gemini-3.5-flash-lite";
export const DEFAULT_FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite";
export const DEFAULT_DECISION_MODEL = process.env.GEMINI_DECISION_MODEL || "gemini-decision-1";

export type ProviderErrorCode =
  | "RATE_LIMITED"
  | "SAFETY_BLOCK"
  | "AUTH_ERROR"
  | "PROVIDER_UNAVAILABLE"
  | "TIMEOUT"
  | "MALFORMED_OUTPUT";

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly retryAfterSeconds?: number;
  readonly status?: number;

  constructor(
    code: ProviderErrorCode,
    message: string,
    opts?: { retryAfterSeconds?: number; status?: number }
  ) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
    this.retryAfterSeconds = opts?.retryAfterSeconds;
    this.status = opts?.status;
  }
}

export interface DecisionQuestion {
  id: string;
  statement: string;
  quote: string;
}

export interface DecisionVerdict {
  choice: "supports" | "contradicts" | "insufficient";
  confidence: number;
  probabilities: {
    supports: number;
    contradicts: number;
    insufficient: number;
  };
}

export interface AIProvider {
  extractStructured<T extends z.ZodType>(params: {
    schema: T;
    systemPrompt: string;
    userPrompt: string;
    deadlineMs: number;
  }): Promise<{ data: z.infer<T>; model: string; attempts: number }>;

  verifyClaimsBatch(params: {
    sourceText: string;
    questions: DecisionQuestion[];
    deadlineMs: number;
  }): Promise<{
    available: boolean;
    model: string;
    verdicts: Record<string, DecisionVerdict>;
    warning?: string;
  }>;
}

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new ProviderError(
      "AUTH_ERROR",
      "Server AI credentials are not configured. You can continue in Manual Review mode."
    );
  }
  return key;
}

function classifyHttpOrSdkError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;

  const obj = err as { status?: number; code?: number; message?: string; name?: string };
  const status = obj?.status ?? obj?.code;
  const msg = String(obj?.message ?? "Provider request failed");

  if (obj?.name === "AbortError" || obj?.name === "TimeoutError" || /timed?\s*out/i.test(msg)) {
    return new ProviderError("TIMEOUT", "AI analysis reached the 25-second deadline.", { status: 504 });
  }
  if (status === 401 || status === 403 || /api key|permission|unauth/i.test(msg)) {
    return new ProviderError("AUTH_ERROR", "AI provider authentication failed.", { status });
  }
  if (status === 429 || /rate limit|quota|resource_exhausted/i.test(msg)) {
    return new ProviderError(
      "RATE_LIMITED",
      "Free-tier AI rate limit reached. Retry shortly or continue in Manual Review mode.",
      { status: 429, retryAfterSeconds: 10 }
    );
  }
  if (/safety|blocked|prohibited/i.test(msg)) {
    return new ProviderError(
      "SAFETY_BLOCK",
      "The AI provider declined to process this text under safety policies.",
      { status: 400 }
    );
  }
  return new ProviderError("PROVIDER_UNAVAILABLE", "AI provider is temporarily unavailable.", {
    status: status ?? 503,
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith("```")) {
    return trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  }
  return trimmed;
}

/**
 * Strips FSM-state-exploding length/count keywords (minLength, maxLength, maxItems, minItems, $schema)
 * before sending JSON Schema to Gemini's structured-output grammar compiler.
 * Full strict length/count limits are still enforced locally via Zod .parse() at the boundary.
 */
function sanitizeJsonSchemaForGemini(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(sanitizeJsonSchemaForGemini);
  }
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
      if (
        key === "$schema" ||
        key === "minLength" ||
        key === "maxLength" ||
        key === "minItems" ||
        key === "maxItems" ||
        key === "additionalProperties"
      ) {
        continue;
      }
      out[key] = sanitizeJsonSchemaForGemini(value);
    }
    return out;
  }
  return node;
}

/**
 * Production Gemini provider using @google/genai for structured extraction
 * and verified v1beta Decisions REST endpoint for batched 0-output-token semantic verification.
 */
export class GeminiProvider implements AIProvider {
  private readonly primaryModel: string;
  private readonly fallbackModel: string;
  private readonly decisionModel: string;

  constructor(opts?: { primaryModel?: string; fallbackModel?: string; decisionModel?: string }) {
    this.primaryModel = opts?.primaryModel ?? DEFAULT_PRIMARY_MODEL;
    this.fallbackModel = opts?.fallbackModel ?? DEFAULT_FALLBACK_MODEL;
    this.decisionModel = opts?.decisionModel ?? DEFAULT_DECISION_MODEL;
  }

  async extractStructured<T extends z.ZodType>(params: {
    schema: T;
    systemPrompt: string;
    userPrompt: string;
    deadlineMs: number;
  }): Promise<{ data: z.infer<T>; model: string; attempts: number }> {
    const apiKey = getApiKey();
    const ai = new GoogleGenAI({ apiKey });
    const jsonSchema = sanitizeJsonSchemaForGemini(
      z.toJSONSchema(params.schema)
    ) as Record<string, unknown>;

    // Bounded route plan: primary -> fallback (max 2 extraction attempts, leaving budget for verification)
    const modelSequence = [this.primaryModel, this.fallbackModel];
    let attempts = 0;
    let lastError: ProviderError | null = null;

    for (let i = 0; i < modelSequence.length; i += 1) {
      const remaining = params.deadlineMs - Date.now();
      if (remaining < 1_500) {
        throw new ProviderError("TIMEOUT", "AI analysis reached its time budget.", { status: 504 });
      }

      const model = modelSequence[i]!;
      attempts += 1;

      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), Math.min(remaining, 18_000));

        let response;
        try {
          response = await ai.models.generateContent({
            model,
            contents: params.userPrompt,
            config: {
              systemInstruction: params.systemPrompt,
              temperature: 0.1,
              responseMimeType: "application/json",
              responseJsonSchema: jsonSchema,
              abortSignal: controller.signal,
            },
          });
        } finally {
          clearTimeout(timer);
        }

        const finishReason = response.candidates?.[0]?.finishReason;
        if (finishReason === "SAFETY" || finishReason === "PROHIBITED_CONTENT") {
          throw new ProviderError(
            "SAFETY_BLOCK",
            "The AI provider declined to process this text under safety policies."
          );
        }

        const rawText = response.text;
        if (!rawText) {
          throw new ProviderError("MALFORMED_OUTPUT", "AI returned an empty structured response.");
        }

        const parsedJson: unknown = JSON.parse(stripJsonFences(rawText));
        const validated = params.schema.parse(parsedJson);
        return { data: validated, model, attempts };
      } catch (err) {
        const classified =
          err instanceof SyntaxError || err instanceof z.ZodError
            ? new ProviderError("MALFORMED_OUTPUT", "AI returned an invalid structured response.")
            : classifyHttpOrSdkError(err);

        lastError = classified;

        // Hard stop on safety blocks and auth errors — never bypass with another model
        if (classified.code === "SAFETY_BLOCK" || classified.code === "AUTH_ERROR") {
          throw classified;
        }

        // Bounded backoff with jitter before single fallback attempt
        if (i < modelSequence.length - 1) {
          const backoffMs = Math.min(1_200, 350 + Math.floor(Math.random() * 400));
          if (params.deadlineMs - Date.now() > backoffMs + 2_000) {
            await sleep(backoffMs);
          }
        }
      }
    }

    throw lastError ?? new ProviderError("PROVIDER_UNAVAILABLE", "AI extraction could not complete.");
  }

  async verifyClaimsBatch(params: {
    sourceText: string;
    questions: DecisionQuestion[];
    deadlineMs: number;
  }): Promise<{
    available: boolean;
    model: string;
    verdicts: Record<string, DecisionVerdict>;
    warning?: string;
  }> {
    if (params.questions.length === 0) {
      return { available: true, model: this.decisionModel, verdicts: {} };
    }

    const remaining = params.deadlineMs - Date.now();
    if (remaining < 1_500) {
      return {
        available: false,
        model: this.decisionModel,
        verdicts: {},
        warning: "Semantic verification skipped due to operation time budget; review claims manually.",
      };
    }

    const apiKey = getApiKey();
    const questionsPayload: Record<string, unknown> = {};

    for (const q of params.questions) {
      questionsPayload[q.id] = {
        type: "choice",
        instructions: `Does the source text explicitly commit to the claim: "${q.statement}" (citing "${q.quote}") without inventing unstated specifics?`,
        criteria: {
          supports:
            "The source text explicitly commits to this exact claim (actor, scope, quantity, and modality) without adding unstated vendors, features, or dates.",
          contradicts: "The source text negates, excludes, or contradicts this claim.",
          insufficient:
            "The source text is vague, optional, conditional, or lacks enough detail to confirm this exact claim.",
        },
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(remaining, 10_000));

    try {
      const resp = await fetch("https://generativelanguage.googleapis.com/v1beta/decisions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          model: this.decisionModel,
          input: params.sourceText,
          questions: questionsPayload,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        return {
          available: false,
          model: this.decisionModel,
          verdicts: {},
          warning: `Semantic verification unavailable (HTTP ${resp.status}); deterministic checks applied and claims marked for human review.`,
        };
      }

      const body = (await resp.json()) as {
        answers?: Record<
          string,
          {
            choice?: string;
            confidence?: number;
            probabilities?: Record<string, number>;
          }
        >;
      };

      const verdicts: Record<string, DecisionVerdict> = {};
      const answers = body.answers ?? {};

      for (const q of params.questions) {
        const ans = answers[q.id];
        if (
          ans &&
          (ans.choice === "supports" || ans.choice === "contradicts" || ans.choice === "insufficient")
        ) {
          verdicts[q.id] = {
            choice: ans.choice,
            confidence: typeof ans.confidence === "number" ? ans.confidence : 0,
            probabilities: {
              supports: ans.probabilities?.supports ?? 0,
              contradicts: ans.probabilities?.contradicts ?? 0,
              insufficient: ans.probabilities?.insufficient ?? 0,
            },
          };
        }
      }

      return { available: true, model: this.decisionModel, verdicts };
    } catch {
      return {
        available: false,
        model: this.decisionModel,
        verdicts: {},
        warning: "Semantic verification timed out or was unreachable; claims remain available for human review.",
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export const defaultGeminiProvider = new GeminiProvider();
