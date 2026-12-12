import { MAX_JSON_BODY_BYTES } from "@/lib/schemas/briefready";

export async function readRequestBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get("content-length")) > MAX_JSON_BODY_BYTES) return null;
  const reader = request.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      size += value.byteLength;
      if (size > MAX_JSON_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}

// Next may normalize 127.0.0.1 to localhost in request.url. Require the actual
// browser Origin to match Host, including its port, even in that case.
export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  const url = new URL(request.url);
  const host = request.headers.get("host");
  if (host && origin !== url.protocol + "//" + host) return false;
  if (origin === url.origin) return true;
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return false;
  return ["localhost", "127.0.0.1", "[::1]"].some(name =>
    host === name + (url.port ? ":" + url.port : ""));
}
