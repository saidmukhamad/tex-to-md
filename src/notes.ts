import type { PandocWarning } from 'pandoc-wasm';

// Pandoc tries to open each package as a file, even when its reader already
// understands the syntax or the package only affects the printed page.
const standardPackages = new Set([
  'amsfonts', 'amsmath', 'amssymb', 'amsthm', 'array', 'babel', 'booktabs',
  'color', 'enumitem', 'fancyhdr', 'float', 'fontenc', 'geometry', 'graphicx',
  'hyperref', 'inputenc', 'longtable', 'mathtools', 'microtype', 'multicol',
  'parskip', 'setspace', 'tabularx', 'url', 'xcolor',
]);

const layoutCommands = new Set([
  'pagestyle', 'thispagestyle', 'pagenumbering', 'setlength', 'addtolength', 'maketitle',
  'vspace', 'hspace', 'vfill', 'hfill', 'smallskip', 'medskip', 'bigskip',
  'noindent', 'indent', 'centering', 'raggedleft', 'raggedright',
  'textwidth', 'linewidth', 'columnwidth', 'arraybackslash', 'normalfont',
  'tiny', 'scriptsize', 'footnotesize', 'small', 'normalsize', 'large',
  'Large', 'LARGE', 'huge', 'Huge', 'newpage', 'clearpage', 'pagebreak',
]);

function conversionNote({ type, verbosity, path, contents, line, pretty }: PandocWarning) {
  const where = line ? ' (line ' + line + ')' : '';
  if (type === 'CouldNotLoadIncludeFile' && typeof path === 'string') {
    if (verbosity === 'INFO' && path.endsWith('.sty')) {
      if (standardPackages.has(path.slice(0, -4))) return;
      return 'Package ' + path + ' is unavailable' + where + '. Check any custom commands.';
    }
    return 'Could not load ' + path + where + '. Paste its contents into the document.';
  }
  if (type === 'SkippedContent' && verbosity === 'INFO' && typeof contents === 'string') {
    const command = /^\\([A-Za-z@]+)/.exec(contents)?.[1];
    if (command && layoutCommands.has(command)) return;
    return 'Skipped ' + contents.trim() + where;
  }
  return pretty.replace(/ at \/stdin line (\d+) column \d+/, ' (line $1)');
}

export function conversionNotes(messages: readonly PandocWarning[]): string[] {
  const notes = new Set<string>();
  for (const message of messages) {
    const note = conversionNote(message);
    if (note) notes.add(note);
  }
  return [...notes];
}
