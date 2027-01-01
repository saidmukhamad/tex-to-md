# LaTeX to Markdown

Paste or type LaTeX, or drop a UTF-8 `.tex` file. The Markdown updates automatically and can be copied or downloaded as a `.md` file. Visit the [converter](https://saidmukhamad.github.io/tex-to-md/).

Choose **Obsidian** for dollar-delimited inline and block equations, or **GitHub** for GitHub's dedicated math syntax. Both use Markdown pipe tables when the cells fit.

Conversion runs in a Web Worker. On the first edit, the worker streams a 2.60 MB XZ-compressed [Pandoc engine](engine/) and decodes it as it arrives. It reuses the engine for subsequent edits, and the browser can cache the download. Document contents stay in the browser.

The converter supports LaTeX fragments and complete documents. It preserves headings, lists, user-defined macros and math when Pandoc can represent them. Complex tables can contain HTML. Print layout is omitted. Conversion notes flag missing files and unsupported commands. Use a single self-contained document when working with `\input` or `\include`.

## Local development

Use Node.js 26 to check and build the TypeScript source.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm run test:browser
python3 -m http.server 8000 --directory dist
```

## Embedding the editor

The standalone page and Module Federation hosts use the same editor. Register the ESM remote at
[`remoteEntry.js`](https://saidmukhamad.github.io/tex-to-md/remoteEntry.js)
with `type: "module"`. The exposed module is `./Converter`.

```ts
const editor = await runtime.loadRemote('texToMd/Converter');
const unmount = editor.mount(container);
// When the host navigates away
unmount();
```

The host provides a container and optional heading as its children. The editor uses a shadow root, inherits the host's colors and typography, and resolves its worker and engine from the remote origin. No framework packages are shared. Deployments can update the editor independently of the host.
