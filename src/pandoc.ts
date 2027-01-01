// Pandoc JSON comes from the bundled reader. Model only the parts that we
// rewrite, and let other blocks and their attributes pass through unchanged.
type MathKind = 'InlineMath' | 'DisplayMath';
export type MathNode<K extends MathKind = MathKind> = { t: 'Math'; c: [{ t: K }, string] };

export type Inline =
  | MathNode
  | { t: 'Space' | 'SoftBreak' | 'LineBreak' }
  | { t: 'Strong' | 'Emph' | 'Strikeout' | 'SmallCaps' | 'Subscript' | 'Superscript' | 'Underline'; c: Inline[] }
  | { t: 'Link' | 'Image' | 'Quoted' | 'Span' | 'Cite'; c: [unknown, Inline[], ...unknown[]] }
  | { t: 'Str' | 'Code' | 'RawInline' | 'Note'; c: unknown };

type Attr = [id: string, classes: string[], properties: [string, string][]];
type Cell = [attributes: Attr, alignment: unknown, rowSpan: number, colSpan: number, blocks: unknown[]];
type Row = [Attr, Cell[]];
type Section = [Attr, Row[]];
type Body = [attributes: Attr, rowHeadColumns: number, header: Row[], body: Row[]];

interface BlockContents {
  Plain: Inline[];
  Para: Inline[];
  Div: [Attr, unknown[]];
  Table: [attributes: Attr, caption: unknown, columns: unknown[], head: Section, bodies: Body[], foot: Section];
}

export type Block<K extends keyof BlockContents> = { t: K; c: BlockContents[K] };
export type Paragraph = Block<'Para' | 'Plain'>;
export type PandocDocument = { meta: Record<string, unknown>; blocks: unknown[] };

export function isBlock<K extends keyof BlockContents>(value: unknown, tag: K): value is Block<K> {
  return typeof value === 'object' && value !== null && 't' in value && value.t === tag;
}

export function isParagraph(value: unknown): value is Paragraph {
  return isBlock(value, 'Plain') || isBlock(value, 'Para');
}
