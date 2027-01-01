import { createEngine } from './engine.js';
import { InputError, toMarkdown } from './convert.js';

let pandoc;
let cache = 'force-cache';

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

self.onmessage = async ({ data: { source, dialect } }) => {
  try {
    pandoc ??= await loadPandoc();
    self.postMessage(await toMarkdown(pandoc, source, dialect));
  } catch (error) {
    self.postMessage({ error: error.message || String(error), retryable: !(error instanceof InputError) });
  }
};
