import { decompress } from 'fzstd';
import { createPandocInstance } from 'pandoc-wasm/core';
import { toMarkdown } from './convert.js';

let pandoc;

async function loadPandoc() {
  let compressed;
  try {
    const response = await fetch(new URL(PANDOC_WASM_NAME, import.meta.url), { cache: 'force-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    compressed = new Uint8Array(await response.arrayBuffer());
  } catch {
    throw new Error('The converter could not be downloaded. Check your connection and try again.');
  }
  try {
    return await createPandocInstance(decompress(compressed));
  } catch (error) {
    if (error instanceof WebAssembly.CompileError) {
      throw new Error('This browser could not load the WebAssembly converter. Try an up-to-date browser.');
    }
    throw error;
  }
}

self.onmessage = async ({ data: { source, dialect } }) => {
  try {
    pandoc ??= await loadPandoc();
    self.postMessage(await toMarkdown(pandoc, source, dialect));
  } catch (error) {
    self.postMessage({ error: error.message || String(error) });
  }
};
