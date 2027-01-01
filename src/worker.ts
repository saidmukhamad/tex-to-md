import { createEngine } from './engine.ts';
import { InputError, toMarkdown } from './convert.ts';
import type { ConversionRequest, ConversionResponse } from './messages.ts';

let pandoc: Awaited<ReturnType<typeof createEngine>> | undefined;
let cache: RequestCache = 'force-cache';

async function loadPandoc() {
  try {
    const response = await fetch(new URL(PANDOC_WASM_NAME, import.meta.url), { cache });
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    return await createEngine(response.body, PANDOC_WASM_BYTES);
  } catch (error) {
    cache = 'reload';
    if (error instanceof WebAssembly.CompileError) {
      throw new Error('This browser could not load the WebAssembly converter. Try an up-to-date browser.');
    }
    throw new Error('The converter could not be downloaded. Check your connection and try again.');
  }
}

self.onmessage = async ({ data: { source, dialect } }: MessageEvent<ConversionRequest>) => {
  let response: ConversionResponse;
  try {
    pandoc ??= await loadPandoc();
    response = await toMarkdown(pandoc, source, dialect);
  } catch (error) {
    response = {
      error: error instanceof Error && error.message ? error.message : String(error),
      retryable: !(error instanceof InputError),
    };
  }
  self.postMessage(response);
};
