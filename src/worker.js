import { createPandocInstance } from 'pandoc-wasm/core';
import { toMarkdown } from './convert.js';

let pandoc;

async function loadPandoc() {
  const response = await fetch(new URL(PANDOC_WASM_NAME, import.meta.url));
  if (!response.ok || !response.body) {
    throw new Error('The converter could not be downloaded. Check your connection and try again.');
  }
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  try {
    return await createPandocInstance(await new Response(stream).arrayBuffer());
  } catch (error) {
    if (error instanceof WebAssembly.CompileError) {
      throw new Error('This browser could not load the WebAssembly converter. Try an up-to-date browser.');
    }
    throw error;
  }
}

self.onmessage = async ({ data: source }) => {
  try {
    pandoc ??= await loadPandoc();
    self.postMessage(await toMarkdown(pandoc, source));
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
