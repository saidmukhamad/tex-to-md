import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { convert } from 'pandoc-wasm';
import { toMarkdown, InputError } from '../src/convert.ts';
import { createEngine } from '../src/engine.ts';
import { conversionNotes } from '../src/notes.ts';
import { isBlock, isParagraph, type PandocDocument } from '../src/pandoc.ts';

// Run the actual browser bundle's engine. The full npm Pandoc is an
// independent reference for reading Markdown back into a document.
const bytes = await readFile(new URL('../engine/pandoc.wasm.xz', import.meta.url));
const pandoc = await createEngine(new Blob([bytes]).stream(), bytes.length);

// Read the second column through Pandoc, catching any extra rows or cells
// introduced by Markdown's handling of vertical bars and line breaks.
async function tableFormulas(markdown: string, from: string) {
  const parsed = await convert({ from, to: 'json' }, markdown);
  const document: PandocDocument = JSON.parse(parsed.stdout);
  const [table] = document.blocks;
  assert.ok(isBlock(table, 'Table'));
  const [, , , , bodies] = table.c;
  return bodies.flatMap(([, , , rows]) => rows.map(([, cells]) => {
    assert.equal(cells.length, 2);
    const block = cells[1]?.[4][0];
    assert.ok(isParagraph(block));
    return block.c.flatMap(node => node.t === 'Math' ? [node.c[1]] : []);
  }));
}

test('converts a document and keeps text formatting and display math', async () => {
  const source = '\\documentclass{article}\n\\begin{document}\n\\section{Example}\n\\emph{Energy}\n\\[E=mc^2\\]\n\\end{document}';
  const { markdown } = await toMarkdown(pandoc, source);
  assert.match(markdown, /^# Example/m);
  assert.match(markdown, /\*Energy\*/);
  assert.match(markdown, /E=mc\^2/);
});

test('round-trips formula pipes and line breaks in a tabularx table', async () => {
  const source = '\\begin{center}\n\\begin{tabularx}{\\textwidth}{l X}\nLabel & Formula \\\\\n\\hline\nExample & $\\frac{1}{|x|}$\\newline where $y = \\|x\\|$ \\\\[8pt]\n\\end{tabularx}\n\\end{center}';
  const { markdown } = await toMarkdown(pandoc, source);
  assert.doesNotMatch(markdown, /<table|<div/);
  assert.match(markdown, /<br>where/);
  const formulae = await tableFormulas(markdown, 'gfm+tex_math_dollars');
  assert.deepEqual(formulae, [[String.raw`\frac{1}{|x|}`, String.raw`y = \|x\|`]]);
});

test('uses separate dollar delimiters for Obsidian inline and display math', async () => {
  const source = 'Inline $x_1$ before\n\\[x_1 = x_0 + 1\\]\n and after.';
  const { markdown } = await toMarkdown(pandoc, source, 'obsidian');
  assert.match(markdown, /^Inline \$x_1\$ before/m);
  assert.match(markdown, /\n\n\$\$\nx_1 = x_0 \+ 1\n\$\$\n\nand after\./);
});

test('keeps Obsidian math and literal vertical bars inside table cells', async () => {
  const source = [
    '\\begin{tabular}{ll}',
    'Label & Formula \\\\',
    '\\hline',
    'Probability & $\\displaystyle J = p(y|x) + \\left|x\\right| + \\|z\\|$ \\\\',
    'Array & $\\begin{array}{c|c} a & b\\end{array}$ \\\\',
    '\\end{tabular}',
  ].join('\n');

  const { markdown } = await toMarkdown(pandoc, source, 'obsidian');
  const formulae = await tableFormulas(markdown, 'gfm-tex_math_gfm+tex_math_dollars');
  assert.deepEqual(formulae, [
    ['\\displaystyle J = p(y\\vert x) + \\left\\vert x\\right\\vert  + \\Vert z\\Vert'],
    ['\\begin{array}{c|c} a & b\\end{array}'],
  ]);
});

test('prepares nested math inside emphasized link labels in simple cells', async () => {
  const source = String.raw`\begin{tabular}{ll}
Title & Math \\
\hline
Row & \href{https://example.com}{\emph{$p(y|x)$}}\newline next \\
\end{tabular}`;
  const { markdown } = await toMarkdown(pandoc, source, 'obsidian');
  assert.ok(markdown.includes(String.raw`[*$p(y\vert x)$*](https://example.com)<br>next`));
});

test('a later spanning cell keeps the original TeX in earlier HTML cells', async () => {
  const source = String.raw`\begin{tabular}{ll}
a & $p(y|x)$ \\
\multicolumn{2}{c}{\[x\]} \\
\end{tabular}`;
  const { markdown } = await toMarkdown(pandoc, source, 'obsidian');
  assert.match(markdown, /colspan="2"/);
  assert.ok(markdown.includes('encoding="application/x-tex">p(y|x)</annotation>'));
});

test('display math stays inside its list item in Obsidian', async () => {
  const source = String.raw`\begin{itemize}\item before \[x\] after\end{itemize}`;
  const { markdown } = await toMarkdown(pandoc, source, 'obsidian');
  assert.equal(markdown, '- before\n\n  $$\n  x\n  $$\n\n  after\n');
});

test('ignores print layout but preserves spacing, bold labels and math', async () => {
  const source = String.raw`\documentclass{article}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,amssymb,tabularx,array,booktabs,multicol}
\pagestyle{empty}
\setlength{\parskip}{0pt}
\begin{document}
\vspace*{\fill}
\begin{center}
{\Large\bfseries Measurements}
\end{center}
{\centering\textbf{Table}\par}
\noindent\hspace*{1cm}\small
\begin{tabularx}{\textwidth}{>{\raggedright\arraybackslash\bfseries}p{2cm} X}
Distance\newline\mdseries\scriptsize (m) & $d = vt$ \\[4pt]
\end{tabularx}
Source\enspace--\enspace\texttt{example.org}
\end{document}`;

  for (const dialect of ['obsidian', 'github'] as const) {
    const { markdown, warnings } = await toMarkdown(pandoc, source, dialect);
    assert.deepEqual(warnings, []);
    assert.ok(markdown.includes('**Distance**<br>(m)'));
    assert.ok(markdown.includes('Source – `example.org`'));
    assert.match(markdown, /d = vt/);
  }
});

test('exposes skipped content and missing input with source line numbers', async () => {
  const source = '\\usepackage{mydefinitions}\n\\input{other}\n\\customtag{important}';
  const { warnings } = await toMarkdown(pandoc, source);
  assert.equal(warnings.length, 3);
  assert.match(warnings[0] ?? '', /mydefinitions\.sty.*line 1/);
  assert.match(warnings[1] ?? '', /other\.tex.*line 2/);
  assert.match(warnings[2] ?? '', /\\customtag\{important\}.*line 3/);
  assert.doesNotMatch(warnings.join('\n'), /\/stdin/);

  const warning = { type: 'SkippedContent', verbosity: 'WARNING', contents: '\\small', pretty: 'Check this' };
  assert.deepEqual(conversionNotes([warning, warning]), ['Check this']);
});

test('keeps multiline display math in one table row for both formats', async () => {
  const source = String.raw`\begin{tabular}{ll}
Label & Formula \\
\hline
Test & \[p(y|x) =
\|x\|\] \\
\end{tabular}`;
  for (const dialect of ['obsidian', 'github'] as const) {
    const { markdown } = await toMarkdown(pandoc, source, dialect);
    assert.equal(markdown.trim().split('\n').length, 3);
    const from = dialect === 'github' ? 'gfm' : 'gfm-tex_math_gfm+tex_math_dollars';
    const formula = dialect === 'github'
      ? '\\displaystyle p(y|x) = \\|x\\|'
      : '\\displaystyle p(y\\vert x) = \\Vert x\\Vert';
    assert.deepEqual(await tableFormulas(markdown, from), [[formula]]);
  }
});

test('handles metadata, user macros, non-ASCII text and literal code', async () => {
  const source = String.raw`\documentclass{article}
\title{A short note}
\newcommand{\R}{\mathbb{R}}
\begin{document}
\maketitle
\section{Résumé}
$x\in\R$ and \verb|\enspace|.
\end{document}`;
  const { markdown, warnings } = await toMarkdown(pandoc, source, 'obsidian');
  assert.match(markdown, /^---\ntitle: A short note\n---\n/);
  assert.ok(markdown.includes('# Résumé'));
  assert.ok(markdown.includes('$x\\in\\mathbb{R}$'));
  assert.ok(markdown.includes('`\\enspace`'));
  assert.deepEqual(warnings, []);
});

test('incomplete input gives an actionable error and the next edit recovers', async () => {
  await assert.rejects(toMarkdown(pandoc, 'Before $x'), e =>
    e instanceof InputError && /line 1/.test(e.message) && !e.message.includes('/stdin'));
  await assert.rejects(toMarkdown(pandoc, '\\begin{itemize}\n\\item one'), /\\end\{itemize\}/);
  const { markdown } = await toMarkdown(pandoc, 'Before $x$', 'obsidian');
  assert.equal(markdown, 'Before $x$\n');
});

test('a truncated download does not leave the decoder waiting', async () => {
  const truncated = new Blob([bytes.subarray(0, 1000)]).stream();
  await assert.rejects(createEngine(truncated, bytes.length), /Incomplete converter/);
});
