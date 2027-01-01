import assert from 'node:assert/strict';
import test from 'node:test';
import { convert } from 'pandoc-wasm';
import { toMarkdown } from '../src/convert.js';

test('converts a document and keeps text formatting and display math', async () => {
  const source = '\\documentclass{article}\n\\begin{document}\n\\section{Example}\n\\emph{Energy}\n\\[E=mc^2\\]\n\\end{document}';
  const { markdown } = await toMarkdown({ convert }, source);
  assert.match(markdown, /^# Example/m);
  assert.match(markdown, /\*Energy\*/);
  assert.match(markdown, /E=mc\^2/);
});

test('round-trips formula pipes and line breaks in a tabularx table', async () => {
  const source = '\\begin{center}\n\\begin{tabularx}{\\textwidth}{l X}\nLabel & Formula \\\\\n\\hline\nExample & $\\frac{1}{|x|}$\\newline where $y = \\|x\\|$ \\\\[8pt]\n\\end{tabularx}\n\\end{center}';
  const { markdown } = await toMarkdown({ convert }, source);
  assert.doesNotMatch(markdown, /<table|<div/);
  assert.match(markdown, /<br>where/);
  const parsed = await convert({ from: 'gfm+tex_math_dollars', to: 'json' }, markdown);
  const [table] = JSON.parse(parsed.stdout).blocks;
  assert.equal(table.t, 'Table');
  const formulaCell = table.c[4][0][3][0][1][1][4][0];
  const formulae = formulaCell.c.filter(node => node.t === 'Math').map(node => node.c[1]);
  assert.deepEqual(formulae, ['\\frac{1}{|x|}', 'y = \\|x\\|']);
});
