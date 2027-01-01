const latex = document.querySelector('#latex');
const markdown = document.querySelector('#markdown');
const dialect = document.querySelector('#dialect');
const inputPane = document.querySelector('#input-pane');
const filePicker = document.querySelector('#tex-file');
const copyButton = document.querySelector('#copy');
const downloadButton = document.querySelector('#download');
const status = document.querySelector('#status');
const retry = document.querySelector('#retry');
const warnings = document.querySelector('#warnings');
const warningSummary = document.querySelector('#warning-summary');
const warningList = document.querySelector('#warning-list');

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

let worker;
let workerTimeout;
let editTimer;
let activeVersion;
let queuedVersion;
let conversionVersion = 0;
let renderedVersion = -1;
let fileReadVersion = 0;
let outputName = 'converted.md';

function report(message, state = '') {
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
    markdown.value = '';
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

function showWarnings(notes) {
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
  report('Converting…');

  const enqueue = () => {
    queuedVersion = conversionVersion;
    startConversion();
  };
  if (delay) editTimer = window.setTimeout(enqueue, delay);
  else enqueue();
}

function finishConversion(data) {
  const version = activeVersion;
  activeVersion = undefined;
  window.clearTimeout(workerTimeout);

  if (version === conversionVersion) {
    markdown.removeAttribute('aria-busy');
    if (data.error) {
      retry.hidden = false;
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

function stopWorker(error) {
  worker?.terminate();
  worker = undefined;
  finishConversion({ error });
}

function startConversion() {
  if (activeVersion !== undefined || queuedVersion !== conversionVersion) return;

  activeVersion = queuedVersion;
  queuedVersion = undefined;
  try {
    if (!worker) {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => finishConversion(data);
      worker.onerror = () => {
        stopWorker('The converter could not start. Try again or reload the page.');
      };
    }
    workerTimeout = window.setTimeout(() => {
      stopWorker('Conversion timed out. Try again or use a smaller section.');
    }, 90_000);
    worker.postMessage({ source: latex.value, dialect: dialect.value });
  } catch {
    stopWorker('The converter could not start. Try an up-to-date browser.');
  }
}

async function openFile(files) {
  if (files.length !== 1 || !/\.tex$/i.test(files[0].name)) {
    report('Choose one .tex file to convert.', 'error');
    return;
  }
  const [file] = files;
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
  if (!event.isComposing) sourceChanged(event.inputType === 'insertFromPaste');
});
latex.addEventListener('compositionend', () => sourceChanged());
document.querySelector('#example').addEventListener('click', () => {
  latex.value = example;
  outputName = 'example.md';
  sourceChanged(true);
});
document.querySelector('#choose-file').addEventListener('click', () => filePicker.click());
filePicker.addEventListener('change', () => {
  if (filePicker.files.length) openFile(Array.from(filePicker.files));
  filePicker.value = '';
});

const isFileDrag = event => event.dataTransfer?.types.includes('Files');
window.addEventListener('dragover', event => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  const overInput = inputPane.contains(event.target);
  inputPane.classList.toggle('dragging', overInput);
  event.dataTransfer.dropEffect = overInput ? 'copy' : 'none';
});
window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) inputPane.classList.remove('dragging');
});
window.addEventListener('drop', event => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  inputPane.classList.remove('dragging');
  if (inputPane.contains(event.target)) openFile(Array.from(event.dataTransfer.files));
});

copyButton.addEventListener('click', async () => {
  const version = conversionVersion;
  try {
    await navigator.clipboard.writeText(markdown.value);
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
