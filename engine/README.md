# Pandoc browser engine

The checked-in `pandoc.wasm.xz` keeps everyday builds fast. Only rebuild it when changing the Haskell entry point, Pandoc, or the toolchain.

`Main.hs` implements the in-memory file protocol used by `pandoc-wasm/core`. It links the LaTeX reader, Pandoc document JSON and CommonMark writer with GitHub extensions. The worker adjusts the document between the reader and writer for the chosen Markdown dialect. Pandoc runs with an empty file tree and HTTP support disabled.

The build uses [Pandoc 3.14](https://github.com/jgm/pandoc/tree/3.14) and its WASI dependency patches. `cabal.project` pins the package index. `pandoc.patch` removes the syntax highlighting database and filename detection for external listings. It also handles LaTeX spacing commands and the switch from bold to medium weight within a group.

## Rebuild

Run the **Rebuild Pandoc engine** GitHub Actions workflow to produce a tested artifact. It leaves Pages and the repository unchanged. To do the same locally, use x86-64 Linux with Git, curl, a C build toolchain, Node.js 26, jq, unzip, patch, XZ Utils, Zstandard, Alex 3.2.7.1 or later and Happy 1.20 or later.

```sh
npm ci
npm run typecheck
npm run build:engine
npm test
npm run build
npm run test:browser
```

Run the commands from the repository root. The script downloads the pinned GHC WASI toolchain into a temporary directory if `wasm32-wasi-cabal` is absent. To reuse an installation, source its `env` file first. The source archive is verified before patching. Binaryen optimizes the linked executable for size, then XZ compresses it with an 8 MiB dictionary.

Commit the resulting file with the sources when updating the engine. The site build uses a content hash in the download URL.

Pandoc and the modified engine are distributed under the [GNU GPL, version 2 or later](../licenses/Pandoc-COPYING.md). See the [upstream copyright notices](https://github.com/jgm/pandoc/blob/3.14/COPYRIGHT).
