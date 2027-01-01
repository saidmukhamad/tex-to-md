import type { PandocInstance } from 'pandoc-wasm/core';
import { conversionNotes } from './notes.ts';
import {
  isBlock, isParagraph,
  type Block, type Inline, type MathNode, type PandocDocument, type Paragraph,
} from './pandoc.ts';

const formats = {
  github: 'gfm+tex_math_dollars',
  obsidian: 'gfm-tex_math_gfm+tex_math_dollars',
};

export type Dialect = keyof typeof formats;
export type ConversionResult = { markdown: string; warnings: string[] };

export class InputError extends Error {}

function sourceError(stderr: string, source: string) {
  const message = stderr.trim();
  const position = /^Error at "\/stdin" \(line (\d+), column (\d+)\):\s*/.exec(message);
  if (!position) return new InputError(message);
  const line = Math.min(Number(position[1]), source.trimEnd().split('\n').length);
  const [, expected] = /\nexpecting (\\end\{[^}]+\})/.exec(message) ?? [];
  if (message.includes('unexpected end of input')) {
    return new InputError(expected
      ? 'Missing ' + expected + ' at the end of the document.'
      : 'Incomplete LaTeX near line ' + line + '. Check for an unclosed brace or math delimiter.');
  }
  return new InputError('Line ' + line + ', column ' + position[2] + ' — ' +
    message.slice(position[0].length).split('\n')[0]);
}

const isDisplayMath = (node: Inline): node is MathNode<'DisplayMath'> =>
  node.t === 'Math' && node.c[0].t === 'DisplayMath';
const isInlineSpace = (node: Inline | undefined) =>
  node?.t === 'Space' || node?.t === 'SoftBreak' || node?.t === 'LineBreak';

const arrayPreamble = /\\begin\s*\{array\}(?:\s*\[[^\]]*\])?\s*\{[^{}]*\}/;
const textArgument = /\\(?:text[a-zA-Z]*|operatorname)\*?\s*\{[^{}]*\}/;
const texControlSequence = /\\(?:[a-zA-Z]+|[\s\S])/;
const mathTokens = new RegExp(
  [arrayPreamble, textArgument, texControlSequence, /\|/].map(pattern => pattern.source).join('|'),
  'g',
);

function obsidianTableMath(tex: string) {
  // A Markdown table treats a literal pipe as a column separator. Unlike a
  // Markdown escape, these TeX delimiters keep the same glyph in Live Preview.
  // Keep the literal syntax in array column specifications and text commands.
  return tex.replace(mathTokens, token => {
    if (token === '|') return '\\vert ';
    if (token === '\\|') return '\\Vert ';
    return token.replaceAll('|', '\\|');
  });
}

function prepareCellMath(node: MathNode, dialect: Dialect): MathNode {
  const [, tex] = node.c;
  // A pipe table has one source line per row, including when a cell contains
  // display-style math.
  const body = isDisplayMath(node) ? `\\displaystyle ${tex.trim()}` : tex;
  const singleLine = body.replace(/\s*\n\s*/g, ' ');
  // The GFM table parser removes the backslash before parsing the formula.
  const formula = dialect === 'github'
    ? singleLine.replaceAll('|', '\\|')
    : obsidianTableMath(singleLine);
  return { ...node, c: [{ t: 'InlineMath' }, formula] };
}

function prepareCellInlines(inlines: Inline[], dialect: Dialect): Inline[] {
  const br: Inline = { t: 'RawInline', c: ['html', '<br>'] };
  return inlines.flatMap<Inline>(node => {
    switch (node.t) {
      case 'LineBreak':
        return br;
      case 'Math':
        return prepareCellMath(node, dialect);
      case 'Strong': case 'Emph': case 'Strikeout': case 'SmallCaps':
      case 'Subscript': case 'Superscript': case 'Underline': {
        // A closing ** after <br> and before a word may render literally.
        const moveBreak = (node.t === 'Strong' || node.t === 'Emph') && node.c.at(-1)?.t === 'LineBreak';
        if (moveBreak) node.c.pop();
        node.c = prepareCellInlines(node.c, dialect);
        if (!moveBreak) return node;
        return node.c.length ? [node, br] : br;
      }
      case 'Link': case 'Image': case 'Quoted': case 'Span': case 'Cite':
        node.c[1] = prepareCellInlines(node.c[1], dialect);
        return node;
      default:
        return node;
    }
  });
}

function prepareTable(table: Block<'Table'>, dialect: Dialect) {
  const [, , , [, headers], bodies, [, footers]] = table.c;
  const rows = [...headers, ...bodies.flatMap(([, , header, body]) => [...header, ...body]), ...footers];
  // Complex tables render as HTML. Check every cell before rewriting any.
  const paragraphs: Paragraph[] = [];
  for (const [, cells] of rows) {
    for (const [, , rowSpan, colSpan, blocks] of cells) {
      if (rowSpan !== 1 || colSpan !== 1 || blocks.length > 1) return table;
      if (!blocks.length) continue;
      const [block] = blocks;
      if (!isParagraph(block)) return table;
      paragraphs.push(block);
    }
  }
  for (const block of paragraphs) block.c = prepareCellInlines(block.c, dialect);
  return table;
}

const isCenter = (node: unknown): node is Block<'Div'> => isBlock(node, 'Div') &&
  node.c[0][0] === '' && node.c[0][1].length === 1 &&
  node.c[0][1][0] === 'center' && node.c[0][2].length === 0;

function prepareMarkdown(value: unknown, dialect: Dialect) {
  if (isBlock(value, 'Table')) return prepareTable(value, dialect);
  // Center-only wrappers affect layout and can interrupt Markdown rendering.
  if (Array.isArray(value) && value.some(isCenter)) {
    return value.flatMap((node: unknown) => isCenter(node) ? node.c[1] : [node]);
  }
  return value;
}

function splitDisplayMath(block: Paragraph) {
  const blocks: (Paragraph | { t: 'RawBlock'; c: [string, string] })[] = [];
  let inlines: Inline[] = [];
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

function formatDisplayMath(nodes: unknown[]): unknown[] {
  return nodes.flatMap(node => {
    if (isBlock(node, 'Table')) return [node];
    if (Array.isArray(node)) return [formatDisplayMath(node)];
    if (typeof node === 'object' && node !== null && 'c' in node && Array.isArray(node.c)) {
      node.c = formatDisplayMath(node.c);
    }
    return isParagraph(node) && node.c.some(isDisplayMath) ? splitDisplayMath(node) : [node];
  });
}

export async function toMarkdown(
  pandoc: Pick<PandocInstance, 'convert'>,
  source: string,
  dialect: Dialect = 'github',
): Promise<ConversionResult> {
  const latex = await pandoc.convert({ from: 'latex', to: 'json' }, source);
  if (latex.stderr.trim() && !latex.stdout) throw sourceError(latex.stderr, source);
  const document: PandocDocument = JSON.parse(latex.stdout, (_key, value: unknown) =>
    prepareMarkdown(value, dialect));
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
    warnings: conversionNotes([...latex.warnings, ...result.warnings]),
  };
}
