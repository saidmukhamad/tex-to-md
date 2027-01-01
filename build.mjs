import { createHash } from 'node:crypto';
import { copyFile, cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const pandocVersion = '3.14';
const wrapperLicense = await readFile('node_modules/pandoc-wasm/LICENSE', 'utf8');
const source = 'Custom LaTeX and Markdown build, patches and sources available at\n' +
  'https://github.com/saidmukhamad/tex-to-md/tree/main/engine\n';
const compressedWasm = await readFile('engine/pandoc.wasm.xz');
const hash = createHash('sha256').update(compressedWasm).digest('hex').slice(0, 12);
const wasmName = `pandoc-${hash}.wasm.xz`;

await rm('dist', { recursive: true, force: true });
await mkdir('dist');
await Promise.all([
  copyFile('src/index.html', 'dist/index.html'),
  copyFile('src/styles.css', 'dist/styles.css'),
  cp('src/fonts', 'dist/fonts', { recursive: true }),
  writeFile('dist/pandoc-wasm-LICENSE.txt', wrapperLicense.replaceAll('X.Y.Z', pandocVersion) + '\n' + source),
  copyFile('licenses/Pandoc-COPYING.md', 'dist/Pandoc-COPYING.txt'),
  copyFile('node_modules/@bjorn3/browser_wasi_shim/LICENSE-MIT', 'dist/browser-wasi-shim-LICENSE.txt'),
  copyFile('licenses/xz-decompress.txt', 'dist/xz-decompress.txt'),
  writeFile(`dist/${wasmName}`, compressedWasm),
  build({
    entryPoints: ['src/remoteEntry.js', 'src/worker.js'],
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
