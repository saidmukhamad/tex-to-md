const formats = {
  github: 'gfm+tex_math_dollars',
  obsidian: 'gfm-tex_math_gfm+tex_math_dollars',
};

const isDisplayMath = node => node.t === 'Math' && node.c[0].t === 'DisplayMath';
const isParagraph = node => node?.t === 'Plain' || node?.t === 'Para';
const isInlineSpace = node => ['Space', 'SoftBreak', 'LineBreak'].includes(node?.t);
const arrayPreamble = /\\begin\s*\{array\}(?:\s*\[[^\]]*\])?\s*\{[^{}]*\}/;
const textArgument = /\\(?:text[a-zA-Z]*|operatorname)\*?\s*\{[^{}]*\}/;
const texControlSequence = /\\(?:[a-zA-Z]+|[\s\S])/;
const mathTokens = new RegExp(
  [arrayPreamble, textArgument, texControlSequence, /\|/].map(pattern => pattern.source).join('|'),
  'g',
);

function obsidianTableMath(tex) {
  // A Markdown table treats a literal pipe as a column separator. Unlike a
  // Markdown escape, these TeX delimiters keep the same glyph in Live Preview.
  // Keep the literal syntax in array column specifications and text commands.
  return tex.replace(mathTokens, token => {
    if (token === '|') return '\\vert ';
    if (token === '\\|') return '\\Vert ';
    return token.replaceAll('|', '\\|');
  });
}

function prepareCellMath(node, dialect) {
  const [style, tex] = node.c;
  if (dialect === 'github') {
    // The GFM table parser removes this escape before parsing the formula.
    if (isDisplayMath(node)) return node;
    return { ...node, c: [style, tex.replaceAll('|', '\\|')] };
  }

  // A pipe table has one source line per row, including when a cell contains
  // display-style math.
  const body = isDisplayMath(node) ? `\\displaystyle ${tex.trim()}` : tex;
  const singleLine = body.replace(/\s*\n\s*/g, ' ');
  return { ...node, c: [{ t: 'InlineMath' }, obsidianTableMath(singleLine)] };
}

function prepareCellInlines(node, dialect) {
  if (Array.isArray(node)) return node.map(child => prepareCellInlines(child, dialect));
  if (node?.t === 'LineBreak') return { t: 'RawInline', c: ['html', '<br>'] };
  if (node?.t === 'Math') return prepareCellMath(node, dialect);
  if (node?.c && node.t !== 'Note') return { ...node, c: prepareCellInlines(node.c, dialect) };
  return node;
}

function prepareTable(table, dialect) {
  const [, , , [, headers], bodies, [, footers]] = table.c;
  const rows = [...headers, ...bodies.flatMap(([, , header, body]) => [...header, ...body]), ...footers];
  const cells = rows.flatMap(([, rowCells]) => rowCells);
  const canUsePipeTable = cells.every(([, , rowSpan, colSpan, blocks]) =>
    rowSpan === 1 && colSpan === 1 &&
    (blocks.length === 0 || (blocks.length === 1 && isParagraph(blocks[0])))
  );
  if (canUsePipeTable) {
    for (const cell of cells) cell[4] = prepareCellInlines(cell[4], dialect);
  }
  return table;
}

const isCenter = node => node?.t === 'Div' &&
  node.c[0][0] === '' && node.c[0][1].length === 1 &&
  node.c[0][1][0] === 'center' && node.c[0][2].length === 0;

function prepareMarkdown(value, dialect) {
  if (value?.t === 'Table') return prepareTable(value, dialect);
  // Center-only wrappers affect layout and can interrupt Markdown rendering.
  if (Array.isArray(value) && value.some(isCenter)) {
    return value.flatMap(node => isCenter(node) ? node.c[1] : [node]);
  }
  return value;
}

function splitDisplayMath(block) {
  const blocks = [];
  let inlines = [];
  for (const inline of [...block.c, null]) {
    if (inline && !isDisplayMath(inline)) {
      inlines.push(inline);
      continue;
    }

    while (isInlineSpace(inlines[0])) inlines.shift();
    while (isInlineSpace(inlines.at(-1))) inlines.pop();
    if (inlines.length) blocks.push({ t: block.t, c: inlines });
    if (inline) {
      blocks.push({ t: 'RawBlock', c: ['markdown', `$$\n${inline.c[1].trim()}\n$$`] });
    }
    inlines = [];
  }
  return blocks;
}

function formatDisplayMath(node) {
  if (node?.t === 'Table') return node;
  if (Array.isArray(node)) {
    return node.flatMap(child => {
      const prepared = formatDisplayMath(child);
      return isParagraph(prepared) && prepared.c.some(isDisplayMath)
        ? splitDisplayMath(prepared)
        : [prepared];
    });
  }
  if (node?.c) return { ...node, c: formatDisplayMath(node.c) };
  return node;
}

export async function toMarkdown(pandoc, source, dialect = 'github') {
  const latex = await pandoc.convert({ from: 'latex', to: 'json' }, source);
  if (latex.stderr.trim() && !latex.stdout) throw new Error(latex.stderr.trim());
  const document = JSON.parse(latex.stdout, (_key, value) => prepareMarkdown(value, dialect));
  if (dialect === 'obsidian') document.blocks = formatDisplayMath(document.blocks);

  const result = await pandoc.convert({
    from: 'json',
    to: formats[dialect],
    standalone: Object.keys(document.meta).length > 0,
    wrap: 'none',
  }, JSON.stringify(document));
  if (result.stderr.trim() && !result.stdout) throw new Error(result.stderr.trim());

  return {
    markdown: result.stdout,
    warnings: [...new Set([...latex.warnings, ...result.warnings].map(warning => warning.pretty))],
  };
}
