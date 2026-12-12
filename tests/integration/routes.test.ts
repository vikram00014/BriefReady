import { isSameOriginRequest } from "@/lib/ai/requestBody";
import { describe, expect, it } from "vitest";
import { POST as analyze } from "@/app/api/analyze/route";
import { POST as clarify } from "@/app/api/clarify/route";

describe.each([analyze, clarify])("API request boundary", post => {
  it("rejects cross-origin input before processing", async () => {
    const response = await post(new Request("https://brief.example/api", {method:"POST",
      headers:{"content-type":"application/json",origin:"https://unrelated.example"},body:"{}"}));
    expect(response.status).toBe(403);
  });
  it("enforces the UTF-8 byte limit without a Content-Length header", async () => {
    const response = await post(new Request("https://brief.example/api",{method:"POST",
      headers:{"content-type":"application/json"},body:"€".repeat(22000)}));
    expect(response.status).toBe(413);
  });
});

it("checks the original loopback host and port even when Next normalizes its URL", () => {
  const check = (origin:string,host:string) => isSameOriginRequest(new Request("http://localhost:3187/api/analyze",{headers:{origin,host}}));
  expect(check("http://127.0.0.1:3187","127.0.0.1:3187")).toBe(true);
  expect(check("http://127.0.0.1:3187","localhost:3187")).toBe(false);
  expect(check("http://localhost:3187","127.0.0.1:3187")).toBe(false);
  expect(check("http://127.0.0.1:3188","127.0.0.1:3188")).toBe(false);
  expect(check("https://unrelated.example","unrelated.example")).toBe(false);
});
