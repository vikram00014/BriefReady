import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { GeminiProvider } from "@/lib/ai/gemini";

beforeEach(() => vi.stubEnv("GEMINI_API_KEY", "test-only"));
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const provider = new GeminiProvider({primaryModel: "primary", fallbackModel: "fallback"});
const extract = () => provider.extractStructured({schema: z.strictObject({ok: z.boolean()}),
  systemPrompt: "test", userPrompt: "test", deadlineMs: Date.now() + 10000});

it("honors Retry-After without retrying a quota rejection", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({}, {status: 429, headers: {"Retry-After":"37"}}));
  vi.stubGlobal("fetch", fetcher);
  await expect(extract()).rejects.toMatchObject({code:"RATE_LIMITED", retryAfterSeconds:37});
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("recovers from a missing primary model with one bounded fallback", async () => {
  const fetcher = vi.fn().mockResolvedValueOnce(Response.json({}, {status:404}))
    .mockResolvedValueOnce(Response.json({candidates:[{content:{parts:[{text:'{"ok":true}'}]}}]}));
  vi.stubGlobal("fetch", fetcher);
  await expect(extract()).resolves.toMatchObject({model:"fallback", attempts:2, data:{ok:true}});
});
it("keeps an invalid verifier answer out of a partial batch", async () => {
  const valid = {choice:"supports", confidence:0.95, probabilities:{supports:0.95, contradicts:0.03, insufficient:0.02}};
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({answers:{a:valid,b:{...valid,confidence:2}}})));
  const result = await provider.verifyClaimsBatch({sourceText:"sample", deadlineMs:Date.now()+10000,
    questions:["a","b","c"].map(id => ({id, statement:id, quote:id}))});
  expect(Object.keys(result.verdicts)).toEqual(["a"]);
  expect(result.warning).toMatch(/1 of 3/);
});
