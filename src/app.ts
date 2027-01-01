import type { ConversionRequest, ConversionResponse } from './messages.ts';

const example = String.raw`\documentclass{article}
\begin{document}

\section{A short example}

Einstein's equation relates \emph{energy} and \textbf{mass}:
\[
  E = mc^2
\]

\begin{itemize}
  \item $m$ is the mass.
  \item $c$ is the speed of light.
\end{itemize}

\end{document}`;

function createWorker() {
  const url = new URL('./worker.js', import.meta.url);
  if (url.origin === location.origin) return new Worker(url, { type: 'module' });

  // Workers need a same-origin entry point. The module import that follows
  // resolves worker.js and its engine relative to the remote on GitHub Pages.
  const blob = new Blob(['import ' + JSON.stringify(url.href)], { type: 'text/javascript' });
  const bootstrap = URL.createObjectURL(blob);
  try {
    return new Worker(bootstrap, { type: 'module' });
  } finally {
    URL.revokeObjectURL(bootstrap);
  }
}

export function connect(root: ShadowRoot) {
  function required<T extends HTMLElement>(id: string, type: new () => T): T {
    const element = root.getElementById(id);
    if (!(element instanceof type)) throw new Error(`Invalid editor element #${id}.`);
    return element;
  }

  const listeners = new AbortController();
  const latex = required('latex', HTMLTextAreaElement);
  const markdown = required('markdown', HTMLTextAreaElement);
  const dialect = required('dialect', HTMLSelectElement);
  const inputPane = required('input-pane', HTMLElement);
  const filePicker = required('tex-file', HTMLInputElement);
  const copyButton = required('copy', HTMLButtonElement);
  const downloadButton = required('download', HTMLButtonElement);
  const status = required('status', HTMLElement);
  const retry = required('retry', HTMLButtonElement);
  const warnings = required('warnings', HTMLDetailsElement);
  const warningSummary = required('warning-summary', HTMLElement);
  const warningList = required('warning-list', HTMLUListElement);

  let worker: Worker | undefined;
  let workerTimeout: number | undefined;
  let editTimer: number | undefined;
  let progressTimer: number | undefined;
  let activeVersion: number | undefined;
  let queuedVersion: number | undefined;
  let conversionVersion = 0;
  let renderedVersion = -1;
  let fileReadVersion = 0;
  let outputName = 'converted.md';

  function report(message: string, state: '' | 'error' = '') {
    if (status.textContent !== message) status.textContent = message;
    status.dataset.state = state;
  }

  function updateExportButtons() {
    copyButton.disabled = downloadButton.disabled = renderedVersion !== conversionVersion || !markdown.value;
  }

  function refreshConversion(immediate = false) {
    conversionVersion += 1;
    queuedVersion = undefined;
    window.clearTimeout(editTimer);
    warnings.hidden = true;
    warnings.open = false;
    retry.hidden = true;
    updateExportButtons();

    if (!latex.value.trim()) {
      outputName = 'converted.md';
      markdown.value = '';
      window.clearTimeout(progressTimer);
      markdown.removeAttribute('aria-busy');
      report('');
      return;
    }
    queueConversion(immediate ? 0 : 200);
  }

  function sourceChanged(immediate = false) {
    fileReadVersion += 1;
    refreshConversion(immediate);
  }

  function showWarnings(notes: readonly string[]) {
    const items = notes.map(note => {
      const item = document.createElement('li');
      item.textContent = note;
      return item;
    });
    warningList.replaceChildren(...items);
    warningSummary.textContent = `Conversion notes (${items.length})`;
    warnings.hidden = items.length === 0;
  }

  function queueConversion(delay = 0) {
    retry.hidden = true;
    markdown.setAttribute('aria-busy', 'true');
    report('');
    window.clearTimeout(progressTimer);
    progressTimer = window.setTimeout(() => report('Converting…'), 350);

    const enqueue = () => {
      queuedVersion = conversionVersion;
      startConversion();
    };
    if (delay) editTimer = window.setTimeout(enqueue, delay);
    else enqueue();
  }

  function finishConversion(data: ConversionResponse) {
    const version = activeVersion;
    activeVersion = undefined;
    window.clearTimeout(workerTimeout);

    if (version === conversionVersion) {
      window.clearTimeout(progressTimer);
      markdown.removeAttribute('aria-busy');
      if ('error' in data) {
        markdown.value = '';
        retry.hidden = !data.retryable;
        report(data.error, 'error');
      } else {
        markdown.value = data.markdown.trim() ? data.markdown : '';
        renderedVersion = version;
        showWarnings(data.warnings);
        updateExportButtons();
        report(markdown.value ? 'Markdown ready.' : 'The document produced no Markdown.');
      }
    }
    startConversion();
  }

  function stopWorker(error: string) {
    worker?.terminate();
    worker = undefined;
    finishConversion({ error, retryable: true });
  }

  function startConversion() {
    if (activeVersion !== undefined || queuedVersion !== conversionVersion) return;

    activeVersion = queuedVersion;
    queuedVersion = undefined;
    try {
      if (!worker) {
        worker = createWorker();
        worker.onmessage = ({ data }: MessageEvent<ConversionResponse>) => finishConversion(data);
        worker.onerror = () => {
          stopWorker('The converter could not start. Try again or reload the page.');
        };
      }
      workerTimeout = window.setTimeout(() => {
        stopWorker('Conversion timed out. Try again or use a smaller section.');
      }, 90_000);
      const request: ConversionRequest = {
        source: latex.value,
        dialect: dialect.value === 'github' ? 'github' : 'obsidian',
      };
      worker.postMessage(request);
    } catch {
      stopWorker('The converter could not start. Try an up-to-date browser.');
    }
  }

  async function openFile(files: FileList) {
    const file = files.item(0);
    if (files.length !== 1 || !file || !/\.tex$/i.test(file.name)) {
      report('Choose one .tex file to convert.', 'error');
      return;
    }
    const version = ++fileReadVersion;
    report(`Reading ${file.name}…`);
    try {
      const source = await file.text();
      if (version !== fileReadVersion) return;
      latex.value = source;
      outputName = `${file.name.slice(0, -4) || 'converted'}.md`;
      sourceChanged(true);
      if (!source.trim()) report('This .tex file is empty.', 'error');
    } catch {
      if (version === fileReadVersion) report('The .tex file could not be read.', 'error');
    }
  }

  retry.addEventListener('click', () => queueConversion());
  dialect.addEventListener('change', () => refreshConversion(true));
  latex.addEventListener('input', event => {
    const input = event instanceof InputEvent ? event : undefined;
    if (!input?.isComposing) sourceChanged(input?.inputType === 'insertFromPaste');
  });
  latex.addEventListener('compositionend', () => sourceChanged());
  required('example', HTMLButtonElement).addEventListener('click', () => {
    latex.value = example;
    outputName = 'example.md';
    sourceChanged(true);
  });
  required('choose-file', HTMLButtonElement).addEventListener('click', () => filePicker.click());
  filePicker.addEventListener('change', () => {
    if (filePicker.files?.length) openFile(filePicker.files);
    filePicker.value = '';
  });

  const { signal } = listeners;
  const fileTransfer = (event: DragEvent) =>
    event.dataTransfer?.types.includes('Files') ? event.dataTransfer : null;
  window.addEventListener('dragover', event => {
    const transfer = fileTransfer(event);
    if (!transfer) return;
    event.preventDefault();
    const overInput = event.composedPath().includes(inputPane);
    inputPane.classList.toggle('dragging', overInput);
    transfer.dropEffect = overInput ? 'copy' : 'none';
  }, { signal });
  window.addEventListener('dragleave', event => {
    if (!event.relatedTarget) inputPane.classList.remove('dragging');
  }, { signal });
  window.addEventListener('drop', event => {
    const transfer = fileTransfer(event);
    if (!transfer) return;
    event.preventDefault();
    inputPane.classList.remove('dragging');
    if (event.composedPath().includes(inputPane)) openFile(transfer.files);
  }, { signal });

  copyButton.addEventListener('click', async () => {
    const version = conversionVersion;
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(markdown.value);
      } else {
        markdown.focus();
        markdown.select();
        if (!document.execCommand('copy')) throw new Error('Clipboard unavailable');
      }
      if (version === conversionVersion) report('Markdown copied.');
    } catch {
      if (version !== conversionVersion) return;
      markdown.focus();
      markdown.select();
      report('Markdown selected. Use your keyboard to copy it.');
    }
  });

  downloadButton.addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([markdown.value], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = outputName;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    report(`Downloading ${outputName}…`);
  });

  updateExportButtons();

  return () => {
    listeners.abort();
    fileReadVersion += 1;
    conversionVersion += 1;
    window.clearTimeout(editTimer);
    window.clearTimeout(progressTimer);
    window.clearTimeout(workerTimeout);
    worker?.terminate();
  };
}
