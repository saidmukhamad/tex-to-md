# LaTeX to Markdown

Paste or type LaTeX, or drop a UTF-8 `.tex` file. The Markdown updates automatically and can be copied or downloaded as a `.md` file. Visit the [converter](https://saidmukhamad.github.io/tex-to-md/).

Choose **Obsidian** for dollar-delimited inline and block equations, or **GitHub** for GitHub's dedicated math syntax. Both use Markdown pipe tables when the cells fit.

Conversion runs in a Web Worker. On the first edit, the worker streams a 2.60 MB XZ-compressed [Pandoc engine](engine/) and decodes it as it arrives. It reuses the engine for subsequent edits, and the browser can cache the download. Document contents stay in the browser.

The converter supports LaTeX fragments and complete documents. It preserves headings, lists, user-defined macros and math when Pandoc can represent them. Complex tables can contain HTML. Print layout is omitted. Conversion notes flag missing files and unsupported commands. Use a single self-contained document when working with `\input` or `\include`.

## Local development

Run these commands with Node.js 24. The local HTTP listener serves static files for development. GitHub Pages serves the same files in production.

```sh
npm ci
npm test
npm run build
npm run test:browser
python3 -m http.server 8000 --directory dist
```

The browser check uses an installed Google Chrome and tests the built site with two simulated origins. CI runs both test suites, enforces a 6,000,000-byte limit on the complete static build, and publishes to GitHub Pages.

## Embedding the editor

The standalone page and Module Federation hosts use the same editor. Register the ESM remote at
[`remoteEntry.js`](https://saidmukhamad.github.io/tex-to-md/remoteEntry.js)
with `type: "module"`. The exposed module is `./Converter`.

```js
const editor = await runtime.loadRemote('texToMd/Converter');
const unmount = editor.mount(container);
// When the host navigates away
unmount();
```

The host provides a container and optional heading as its children. The editor uses a shadow root, inherits the host's colors and typography, and resolves its worker and engine from the remote origin. No framework packages are shared. Deployments can update the editor independently of the host.

The distribution includes license notices for [Pandoc](https://github.com/jgm/pandoc/tree/3.14), the [pandoc-wasm wrapper](https://github.com/pandoc/pandoc-wasm/tree/v1.2.0), [Browser WASI Shim](https://github.com/bjorn3/browser_wasi_shim), [xz-decompress](https://github.com/httptoolkit/xz-decompress), and the font.
