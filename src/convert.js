function prepareCellInlines(node) {
  if (Array.isArray(node)) return node.map(prepareCellInlines);
  if (node?.t === 'LineBreak') return { t: 'RawInline', c: ['html', '<br>'] };
  if (node?.t === 'Math' && node.c[0].t === 'InlineMath') {
    // The GFM table parser removes this escape before parsing the formula.
    return { ...node, c: [node.c[0], node.c[1].replaceAll('|', '\\|')] };
  }
  if (node?.c && node.t !== 'Note') return { ...node, c: prepareCellInlines(node.c) };
  return node;
}

function prepareTable(table) {
  const [, , , [, headers], bodies, [, footers]] = table.c;
  const rows = [...headers, ...bodies.flatMap(([, , header, body]) => [...header, ...body]), ...footers];
  const cells = rows.flatMap(([, rowCells]) => rowCells);
  const canUsePipeTable = cells.every(([, , rowSpan, colSpan, blocks]) =>
    rowSpan === 1 && colSpan === 1 &&
    (blocks.length === 0 || (blocks.length === 1 && ['Plain', 'Para'].includes(blocks[0].t)))
  );
  if (canUsePipeTable) {
    for (const cell of cells) cell[4] = prepareCellInlines(cell[4]);
  }
  return table;
}

const isCenter = node => node?.t === 'Div' &&
  node.c[0][0] === '' && node.c[0][1].length === 1 &&
  node.c[0][1][0] === 'center' && node.c[0][2].length === 0;

function prepareMarkdown(_key, value) {
  if (value?.t === 'Table') return prepareTable(value);
  // Center-only wrappers affect layout and can interrupt Markdown rendering.
  if (Array.isArray(value) && value.some(isCenter)) {
    return value.flatMap(node => isCenter(node) ? node.c[1] : [node]);
  }
  return value;
}

export async function toMarkdown(pandoc, source) {
  const latex = await pandoc.convert({ from: 'latex', to: 'json' }, source);
  if (latex.stderr.trim() && !latex.stdout) throw new Error(latex.stderr.trim());
  const document = JSON.parse(latex.stdout, prepareMarkdown);
  const result = await pandoc.convert({
    from: 'json',
    to: 'gfm+tex_math_dollars',
    standalone: Object.keys(document.meta).length > 0,
    wrap: 'none',
  }, JSON.stringify(document));
  if (result.stderr.trim() && !result.stdout) throw new Error(result.stderr.trim());

  return {
    markdown: result.stdout,
    warnings: [...new Set([...latex.warnings, ...result.warnings].map(warning => warning.pretty))],
  };
}
