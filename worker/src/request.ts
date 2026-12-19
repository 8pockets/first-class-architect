const MAX_BODY_BYTES = 256 * 1024;

export class InputError extends Error {}
export class PayloadTooLarge extends InputError {}

export async function readRequestBody(request: Request): Promise<unknown> {
  if (!request.body || !/^application\/json(?:\s*;|$)/i.test(request.headers.get("Content-Type") ?? "")) {
    throw new InputError("JSON is required");
  }
  if (Number(request.headers.get("Content-Length")) > MAX_BODY_BYTES) throw new PayloadTooLarge();
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false });
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        await reader.cancel();
        throw new PayloadTooLarge();
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join(""));
  } catch (error) {
    if (error instanceof PayloadTooLarge) throw error;
    throw new InputError("Invalid JSON");
  } finally {
    reader.releaseLock();
  }
}
