import xz from 'xz-decompress';
import { createPandocInstance } from 'pandoc-wasm/core';

export async function createEngine(body: ReadableStream<Uint8Array>, expectedBytes: number) {
  // Start decoding while chunks arrive. Reject truncated streams before the
  // decoder can wait for input that will never arrive.
  let received = 0;
  const checked = body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      received += chunk.byteLength;
      controller.enqueue(chunk);
    },
    flush() {
      if (received !== expectedBytes) throw new Error('Incomplete converter download.');
    },
  }));
  const decoded = new Response(new xz.XzReadableStream(checked));
  return createPandocInstance(await decoded.arrayBuffer());
}
