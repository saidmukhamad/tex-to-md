import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const pandocVersion = '3.14';
const notices = [
  'LaTeX to Markdown · https://github.com/saidmukhamad/tex-to-md',
  'Modified Pandoc engine and sources · https://github.com/saidmukhamad/tex-to-md/tree/main/engine',
  (await readFile('node_modules/pandoc-wasm/LICENSE', 'utf8')).replaceAll('X.Y.Z', pandocVersion),
  await readFile('licenses/Pandoc-COPYING.md', 'utf8'),
  'Browser WASI Shim',
  await readFile('node_modules/@bjorn3/browser_wasi_shim/LICENSE-MIT', 'utf8'),
  await readFile('licenses/xz-decompress.txt', 'utf8'),
  'Source Sans 3',
  await readFile('src/fonts/source-sans-3/OFL.txt', 'utf8'),
];
const compressedWasm = await readFile('engine/pandoc.wasm.xz');
const hash = createHash('sha256').update(compressedWasm).digest('hex').slice(0, 12);
const wasmName = `pandoc-${hash}.wasm.xz`;

await rm('dist', { recursive: true, force: true });
await mkdir('dist');
await Promise.all([
  copyFile('src/index.html', 'dist/index.html'),
  copyFile('src/favicon.ico', 'dist/favicon.ico'),
  copyFile('src/styles.css', 'dist/styles.css'),
  cp('src/fonts', 'dist/fonts', { recursive: true, filter: path => !path.endsWith('OFL.txt') }),
  writeFile('dist/notices.txt', notices.join('\n\n')),
  writeFile(`dist/${wasmName}`, compressedWasm),
  build({
    entryPoints: ['src/standalone.ts', 'src/remoteEntry.ts', 'src/worker.ts'],
    // Load the same editor module as a federated host, without bundling a second copy.
    external: ['./remoteEntry.js'],
    loader: { '.css': 'text', '.html': 'text' },
    bundle: true,
    format: 'esm',
    outdir: 'dist',
    minify: true,
    define: {
      PANDOC_WASM_NAME: JSON.stringify(wasmName),
      PANDOC_WASM_BYTES: String(compressedWasm.length),
    },
    legalComments: 'eof',
  }),
]);

// Count even optional files and assume no HTTP compression. This upper
// bound covers the whole standalone app through the first conversion.
let bytes = 0;
for (const file of await readdir('dist', { recursive: true })) {
  const entry = await stat('dist/' + file);
  if (entry.isFile()) bytes += entry.size;
}
console.log(`Engine: ${compressedWasm.length} bytes. Entire site: ${bytes} bytes.`);
if (bytes >= 6_000_000) throw new Error('The static build must be smaller than 6 MB.');
