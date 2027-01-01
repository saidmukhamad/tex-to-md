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

test('uses separate dollar delimiters for Obsidian inline and display math', async () => {
  const source = 'Inline $x_1$ before\n\\[x_1 = x_0 + 1\\]\n and after.';
  const { markdown } = await toMarkdown({ convert }, source, 'obsidian');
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

  const { markdown } = await toMarkdown({ convert }, source, 'obsidian');
  const parsed = await convert({ from: 'gfm-tex_math_gfm+tex_math_dollars', to: 'json' }, markdown);
  const [table] = JSON.parse(parsed.stdout).blocks;
  assert.equal(table.t, 'Table');

  const formulae = table.c[4][0][3].map(([, cells]) => cells[1][4][0].c[0].c[1]);
  assert.deepEqual(formulae, [
    '\\displaystyle J = p(y\\vert x) + \\left\\vert x\\right\\vert  + \\Vert z\\Vert',
    '\\begin{array}{c|c} a & b\\end{array}',
  ]);
});
