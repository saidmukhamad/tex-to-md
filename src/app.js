const form = document.querySelector('#converter');
const latex = document.querySelector('#latex');
const markdown = document.querySelector('#markdown');
const inputPane = document.querySelector('#input-pane');
const filePicker = document.querySelector('#tex-file');
const convertButton = document.querySelector('#convert');
const copyButton = document.querySelector('#copy');
const downloadButton = document.querySelector('#download');
const status = document.querySelector('#status');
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
let timeout;
let pending = false;
let ready = false;
let sourceVersion = 0;
let outputName = 'converted.md';

function report(message, state = '') {
  status.textContent = message;
  status.dataset.state = state;
}

function updateButtons() {
  convertButton.disabled = pending || !latex.value.trim();
  copyButton.disabled = downloadButton.disabled = !markdown.value;
}

function resetOutput() {
  markdown.value = '';
  warnings.hidden = true;
  warnings.open = false;
  warningList.replaceChildren();
  updateButtons();
}

function finishConversion() {
  window.clearTimeout(timeout);
  pending = false;
  markdown.removeAttribute('aria-busy');
  updateButtons();
}

function stopWorker() {
  worker?.terminate();
  worker = undefined;
  ready = false;
  finishConversion();
}

function sourceChanged() {
  sourceVersion += 1;
  if (pending) stopWorker();
  resetOutput();
  report('');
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

function startConversion() {
  if (pending || !latex.value.trim()) return;

  sourceVersion += 1;
  resetOutput();
  try {
    if (!worker) {
      worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        if (data.error) {
          finishConversion();
          report(data.error, 'error');
          return;
        }
        ready = true;
        markdown.value = data.markdown.trim() ? data.markdown : '';
        showWarnings(data.warnings);
        finishConversion();
        report(markdown.value ? 'Markdown ready.' : 'The document produced no Markdown.');
      };
      worker.onerror = () => {
        stopWorker();
        report('The converter could not start. Reload the page and try again.', 'error');
      };
    }
    pending = true;
    updateButtons();
    markdown.setAttribute('aria-busy', 'true');
    report(ready ? 'Converting…' : 'Loading the converter for the first conversion…');
    timeout = window.setTimeout(() => {
      stopWorker();
      report('Conversion timed out. Try again or convert a smaller section.', 'error');
    }, 90_000);
    worker.postMessage(latex.value);
  } catch {
    stopWorker();
    report('The converter could not start. Try an up-to-date browser.', 'error');
  }
}

async function openFile(files) {
  if (files.length !== 1 || !/\.tex$/i.test(files[0].name)) {
    report('Choose one .tex file to convert.', 'error');
    return;
  }
  const [file] = files;
  const version = ++sourceVersion;
  report(`Reading ${file.name}…`);
  try {
    const source = await file.text();
    if (version !== sourceVersion) return;
    sourceChanged();
    latex.value = source;
    outputName = `${file.name.slice(0, -4) || 'converted'}.md`;
    updateButtons();
    if (source.trim()) startConversion();
    else report('This .tex file is empty.', 'error');
  } catch {
    if (version === sourceVersion) report('The .tex file could not be read.', 'error');
  }
}

form.addEventListener('submit', event => {
  event.preventDefault();
  startConversion();
});
form.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing) {
    event.preventDefault();
    startConversion();
  }
});
latex.addEventListener('input', sourceChanged);
document.querySelector('#example').addEventListener('click', () => {
  sourceChanged();
  latex.value = example;
  outputName = 'example.md';
  startConversion();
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
  const version = sourceVersion;
  try {
    await navigator.clipboard.writeText(markdown.value);
    if (version === sourceVersion) report('Markdown copied.');
  } catch {
    if (version !== sourceVersion) return;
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

updateButtons();
