import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const pandocVersion = (await readFile('node_modules/pandoc-wasm/pandoc-version.txt', 'utf8')).trim();
const wrapperLicense = await readFile('node_modules/pandoc-wasm/LICENSE', 'utf8');
const wasm = await readFile(require.resolve('pandoc-wasm/pandoc.wasm'));
const hash = createHash('sha256').update(wasm).digest('hex').slice(0, 12);
const wasmName = `pandoc-${hash}.wasm.gz`;

await mkdir('dist', { recursive: true });
await Promise.all([
  copyFile('src/index.html', 'dist/index.html'),
  copyFile('src/styles.css', 'dist/styles.css'),
  writeFile('dist/pandoc-wasm-LICENSE.txt', wrapperLicense.replaceAll('X.Y.Z', pandocVersion)),
  copyFile('licenses/Pandoc-COPYING.md', 'dist/Pandoc-COPYING.txt'),
  copyFile('node_modules/@bjorn3/browser_wasi_shim/LICENSE-MIT', 'dist/browser-wasi-shim-LICENSE.txt'),
  writeFile(`dist/${wasmName}`, gzipSync(wasm, { level: 9 })),
  build({
    entryPoints: ['src/app.js', 'src/worker.js'],
    bundle: true,
    format: 'esm',
    outdir: 'dist',
    define: { PANDOC_WASM_NAME: JSON.stringify(wasmName) },
    legalComments: 'eof',
  }),
]);
