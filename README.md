# LaTeX to Markdown

Paste or type LaTeX, or drop a UTF-8 `.tex` file. The Markdown updates automatically and can be copied or downloaded as a `.md` file. Visit the [converter](https://saidmukhamad.github.io/tex-to-md/).

Choose **Obsidian** for dollar-delimited inline and block equations, or **GitHub** for GitHub's dedicated math syntax. Both use Markdown pipe tables when the cells fit.

Conversion runs in a Web Worker with [Pandoc for WebAssembly](https://github.com/pandoc/pandoc-wasm). The browser downloads the Zstandard-compressed engine on first use and can reuse its cached copy. Document contents stay in the browser.

The converter supports LaTeX fragments and complete documents. It preserves headings, lists, and TeX math, and uses pipe tables where Markdown can represent the cells. Complex tables can contain HTML. Page layout and package-specific commands may be skipped. Use a single self-contained document when working with `\input` or `\include`.

## Local development

Run these commands with Node.js 24. The local HTTP listener serves static files for development. GitHub Pages serves the same files in production.

```sh
npm ci
npm test
npm run build
python3 -m http.server 8000 --directory dist
```

The published engine uses [Pandoc 3.14 source](https://github.com/jgm/pandoc/tree/3.14), the [pandoc-wasm build and wrapper](https://github.com/pandoc/pandoc-wasm/tree/v1.2.0), and the [Browser WASI Shim](https://github.com/bjorn3/browser_wasi_shim). The distribution includes their license notices.
