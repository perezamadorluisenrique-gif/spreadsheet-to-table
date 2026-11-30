// Copied cells also carry an HTML table, and that table remembers what the
// plain text cannot: bold, italic, code, strikethrough and links. This reads
// it into the same rows the plain text gives, with those marks written as
// Markdown, so a header in bold or a column of links survives the paste.
//
// It is only ever used to dress up the plain-text rows (see `withFormatting`):
// if the HTML does not have exactly the same shape, or has no formatting at
// all, the plain text wins and the result is what it always was. Nothing is
// parsed with the DOM and nothing from the clipboard is ever inserted as
// HTML: the output is Markdown text.

import type { Rows } from './delimited.ts';
import { safeHref } from './html.ts';

interface Segment {
  text: string;
  bold: boolean;
  italic: boolean;
  code: boolean;
  strike: boolean;
  href: string | null;
}

interface Mark {
  tag: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
  strike?: boolean;
  href?: string | null;
}

const MAX_SPAN = 100;
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return whole;
      return code === 0xa0 ? ' ' : String.fromCodePoint(code);
    }
    return NAMED[name.toLowerCase()] ?? whole;
  });
}

function attr(attrs: string, name: string): string | null {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs);
  return m ? decode(m[1] ?? m[2] ?? m[3] ?? '') : null;
}

/** The marks an element adds. Google Docs and Sheets use styled spans instead of `<b>` and `<i>`. */
function markOf(tag: string, attrs: string): Mark {
  const style = (attr(attrs, 'style') ?? '').toLowerCase().replace(/\s+/g, '');
  const mark: Mark = { tag };
  const weight = /font-weight:(\w+)/.exec(style)?.[1];
  const boldStyle = weight !== undefined && (weight === 'bold' || weight === 'bolder' || Number(weight) >= 600);
  const normalWeight = weight !== undefined && !boldStyle;
  if (tag === 'b' || tag === 'strong') mark.bold = !normalWeight;
  else if (boldStyle) mark.bold = true;
  if (tag === 'i' || tag === 'em' || /font-style:italic/.test(style)) mark.italic = true;
  if (tag === 'code' || tag === 'kbd' || tag === 'tt') mark.code = true;
  if (tag === 's' || tag === 'strike' || tag === 'del' || /text-decoration:[^;]*line-through/.test(style)) mark.strike = true;
  if (tag === 'a') mark.href = safeHref(attr(attrs, 'href') ?? '');
  return mark;
}

interface Cell {
  segments: Segment[];
  colspan: number;
  rowspan: number;
}

/** The first table in the HTML as cells with formatted segments, or null when there is none or it nests another. */
function readCells(html: string): Cell[][] | null {
  const start = html.search(/<table[\s>]/i);
  if (start === -1) return null;
  const body = html
    .slice(start)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style)[\s\S]*?<\/\1\s*>/gi, '');

  const rows: Cell[][] = [];
  let row: Cell[] | null = null;
  let cell: Cell | null = null;
  const marks: Mark[] = [];
  let depth = 0;
  let ended = false;

  const tokens = /<(\/?)([a-z][a-z0-9]*)\b([^>]*)>|([^<]+|<)/gi;
  for (let m = tokens.exec(body); m && !ended; m = tokens.exec(body)) {
    if (m[4] !== undefined) {
      if (cell) {
        const text = decode(m[4]).replace(/\s+/g, ' ');
        if (text !== '') cell.segments.push(segment(text, marks));
      }
      continue;
    }
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    const attrs = m[3];
    if (tag === 'table') {
      if (closing) {
        depth--;
        if (depth === 0) ended = true;
      } else {
        depth++;
        if (depth > 1) return null;
      }
    } else if (tag === 'tr') {
      if (closing) {
        row = null;
        cell = null;
      } else {
        row = [];
        rows.push(row);
        cell = null;
        marks.length = 0;
      }
    } else if (tag === 'td' || tag === 'th') {
      if (closing) {
        cell = null;
        marks.length = 0;
      } else {
        if (!row) {
          row = [];
          rows.push(row);
        }
        cell = {
          segments: [],
          colspan: span(attr(attrs, 'colspan')),
          rowspan: span(attr(attrs, 'rowspan')),
        };
        row.push(cell);
        marks.length = 0;
      }
    } else if (tag === 'br') {
      if (cell && !closing) cell.segments.push(segment('\n', []));
    } else if (tag === 'p' || tag === 'div' || tag === 'li') {
      // A new paragraph inside a cell is a line break, but not before any text.
      if (cell && !closing && cell.segments.some((s) => s.text.trim() !== '')) cell.segments.push(segment('\n', []));
    } else if (cell && !closing && !/\/\s*$/.test(attrs)) {
      marks.push(markOf(tag, attrs));
    } else if (cell && closing) {
      for (let i = marks.length - 1; i >= 0; i--) {
        if (marks[i].tag === tag) {
          marks.length = i;
          break;
        }
      }
    }
  }
  return rows.length ? rows : null;
}

function span(value: string | null): number {
  const n = value === null ? 1 : parseInt(value, 10);
  return Number.isFinite(n) && n > 1 ? Math.min(n, MAX_SPAN) : 1;
}

function segment(text: string, marks: Mark[]): Segment {
  const seg: Segment = { text, bold: false, italic: false, code: false, strike: false, href: null };
  for (const mark of marks) {
    if (mark.bold) seg.bold = true;
    if (mark.italic) seg.italic = true;
    if (mark.code) seg.code = true;
    if (mark.strike) seg.strike = true;
    if (mark.href) seg.href = mark.href;
  }
  return seg;
}

function sameFormat(a: Segment, b: Segment): boolean {
  return a.bold === b.bold && a.italic === b.italic && a.code === b.code && a.strike === b.strike && a.href === b.href;
}

function isFormatted(s: Segment): boolean {
  return s.bold || s.italic || s.code || s.strike || s.href !== null;
}

/** Writes one run of equally formatted text, keeping spaces outside the marks so `** x**` never happens. */
function renderRun(text: string, f: Segment): string {
  const lead = /^\s*/.exec(text)![0];
  const core = text.trim();
  if (core === '' || !isFormatted(f)) return text;
  const tail = text.slice(lead.length + core.length);
  let out = core;
  if (f.code) {
    const fence = out.includes('`') ? '``' : '`';
    out = `${fence}${out.includes('`') ? ' ' : ''}${out}${out.includes('`') ? ' ' : ''}${fence}`;
  }
  if (f.strike) out = `~~${out}~~`;
  if (f.italic) out = `*${out}*`;
  if (f.bold) out = `**${out}**`;
  if (f.href) out = `[${out.replace(/([[\]])/g, '\\$1')}](${f.href.replace(/\)/g, '%29').replace(/\s/g, '%20')})`;
  return lead + out + tail;
}

function renderCell(segments: Segment[]): string {
  const runs: Segment[] = [];
  for (const seg of segments) {
    const last = runs[runs.length - 1];
    if (last && sameFormat(last, seg)) last.text += seg.text;
    else runs.push({ ...seg });
  }
  return runs
    .map((run) => renderRun(run.text, run))
    .join('')
    .replace(/ {2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim();
}

/** The cell as plain text, to tell whether the HTML says the same as the plain text. */
function plainOf(segments: Segment[]): string {
  return segments
    .map((s) => s.text)
    .join('')
    .replace(/ *\n */g, '\n')
    .trim();
}

/**
 * The first HTML table as rows of Markdown cells, and whether any cell
 * carries formatting. Merged cells are spread over the grid: a column span
 * leaves empty cells to its right, a row span empty cells below.
 */
export function htmlToRows(html: string): { rows: Rows; plain: Rows; formatted: boolean } | null {
  const cells = readCells(html);
  if (!cells) return null;
  const rows: Rows = [];
  const plain: Rows = [];
  const taken = new Set<string>();
  let formatted = false;
  let width = 0;
  cells.forEach((cellsInRow, r) => {
    rows[r] ??= [];
    plain[r] ??= [];
    let c = 0;
    for (const cell of cellsInRow) {
      while (taken.has(`${r},${c}`)) c++;
      const text = renderCell(cell.segments);
      const bare = plainOf(cell.segments);
      if (cell.segments.some(isFormatted) && text !== bare) formatted = true;
      for (let dr = 0; dr < cell.rowspan; dr++) {
        for (let dc = 0; dc < cell.colspan; dc++) {
          const first = dr === 0 && dc === 0;
          rows[r + dr] ??= [];
          plain[r + dr] ??= [];
          rows[r + dr][c + dc] = first ? text : '';
          plain[r + dr][c + dc] = first ? bare : '';
          if (!first) taken.add(`${r + dr},${c + dc}`);
        }
      }
      c += cell.colspan;
    }
  });
  for (const row of rows) width = Math.max(width, row.length);
  for (const grid of [rows, plain]) {
    for (let r = 0; r < grid.length; r++) {
      grid[r] ??= [];
      for (let c = 0; c < width; c++) grid[r][c] ??= '';
    }
  }
  // A copied selection often ends in empty rows, and plain text drops them.
  while (rows.length > 0 && rows[rows.length - 1].every((x) => x.trim() === '')) {
    rows.pop();
    plain.pop();
  }
  return { rows, plain, formatted };
}

function normal(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The plain-text rows, with the formatting of the HTML table put back in.
 * Only when the HTML is the same table: the same number of rows and columns
 * and the same words in every cell. Anything else returns the plain rows
 * untouched, so this can never change what a paste means.
 */
export function withFormatting(plainRows: Rows, html: string | null | undefined): Rows {
  if (!html) return plainRows;
  const read = htmlToRows(html);
  if (!read || !read.formatted) return plainRows;
  if (read.rows.length !== plainRows.length) return plainRows;
  for (let r = 0; r < plainRows.length; r++) {
    if (read.rows[r].length !== plainRows[r].length) return plainRows;
    for (let c = 0; c < plainRows[r].length; c++) {
      if (normal(read.plain[r][c]) !== normal(plainRows[r][c])) return plainRows;
    }
  }
  return read.rows;
}
