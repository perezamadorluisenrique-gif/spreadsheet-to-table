import { App, Editor, FuzzySuggestModal, Menu, Modal, Notice, Plugin, PluginSettingTab, Setting, TFile, getIcon, normalizePath } from 'obsidian';
import type { SettingDefinitionItem } from 'obsidian';

import { readAnyDelimited, readDelimitedFile, spreadsheetRows, toCsv, toTsv } from './src/delimited.ts';
import type { Rows } from './src/delimited.ts';
import { tableToHtml, tableToPlainRows } from './src/html.ts';
import { withFormatting } from './src/htmlcells.ts';
import { jsonToRows } from './src/json.ts';
import {
  DEFAULT_TABLE_OPTIONS,
  findTable,
  inCodeOrFrontmatter,
  placeBlock,
  tableRows,
  toMarkdownTable,
  unquote,
} from './src/markdown.ts';
import type { TableOptions } from './src/markdown.ts';
import {
  cellStart,
  deleteColumn,
  deleteRow,
  insertColumn,
  insertRow,
  isError,
  moveColumn,
  moveRow,
  setAlignment,
} from './src/tabletools.ts';
import type { Outcome } from './src/tabletools.ts';
import { columnAt, readTable, sortBody, transpose, writeTable } from './src/transform.ts';
import type { Align, SourceTable } from './src/transform.ts';
import { t } from './src/i18n.ts';
import { moreDefinitions, renderMore } from './src/more-link.ts';

/** Older names (or the nearest icon) for Lucide icons that older Obsidian versions lack. */
const OLDER_ICONS: Record<string, string> = {
  'arrow-down-az': 'sort-asc',
  'arrow-up-za': 'sort-desc',
  'arrow-down-up': 'rotate-cw',
  'between-horizontal-start': 'list-plus',
  'between-horizontal-end': 'list-plus',
  'between-vertical-start': 'columns',
  'between-vertical-end': 'columns',
  braces: 'curly-braces',
  'clipboard-paste': 'clipboard',
  'remove-formatting': 'eraser',
  'table-properties': 'table',
};

/** `name`, or its older counterpart when this Obsidian's icon set does not have it: an unknown icon draws nothing. */
function lucide(name: string): string {
  const older = OLDER_ICONS[name];
  return older && !getIcon(name) ? older : name;
}


const ALIGNMENTS: Align[] = ['none', 'left', 'center', 'right'];

/**
 * A table action: one entry gives a command, a context-menu item and a row
 * in the "Table tools" picker, so the three cannot drift apart.
 */
interface TableAction {
  id: string;
  name: string;
  icon: string;
  /** Shown straight in the editor's context menu, with this title, not only in the picker. */
  menu?: string;
  run: (table: SourceTable, row: number, column: number) => Outcome;
}

const TABLE_ACTIONS: TableAction[] = [
  { id: 'insert-row-above', name: t('action.insertRowAbove'), icon: lucide('between-horizontal-start'), run: (t, r) => insertRow(t, r, 'above') },
  { id: 'insert-row-below', name: t('action.insertRowBelow'), icon: lucide('between-horizontal-end'), menu: t('menu.insertRowBelow'), run: (t, r) => insertRow(t, r, 'below') },
  { id: 'delete-row', name: t('action.deleteRow'), icon: lucide('trash-2'), menu: t('menu.deleteRow'), run: (t, r, c) => deleteRow(t, r, c) },
  { id: 'move-row-up', name: t('action.moveRowUp'), icon: lucide('arrow-up'), run: (t, r, c) => moveRow(t, r, 'up', c) },
  { id: 'move-row-down', name: t('action.moveRowDown'), icon: lucide('arrow-down'), run: (t, r, c) => moveRow(t, r, 'down', c) },
  { id: 'insert-column-left', name: t('action.insertColumnLeft'), icon: lucide('between-vertical-start'), run: (t, r, c) => insertColumn(t, c, 'left', r) },
  { id: 'insert-column-right', name: t('action.insertColumnRight'), icon: lucide('between-vertical-end'), menu: t('menu.insertColumnRight'), run: (t, r, c) => insertColumn(t, c, 'right', r) },
  { id: 'delete-column', name: t('action.deleteColumn'), icon: lucide('trash'), menu: t('menu.deleteColumn'), run: (t, r, c) => deleteColumn(t, c, r) },
  { id: 'move-column-left', name: t('action.moveColumnLeft'), icon: lucide('arrow-left'), run: (t, r, c) => moveColumn(t, c, 'left', r) },
  { id: 'move-column-right', name: t('action.moveColumnRight'), icon: lucide('arrow-right'), run: (t, r, c) => moveColumn(t, c, 'right', r) },
  { id: 'align-column-left', name: t('action.alignLeft'), icon: lucide('align-left'), run: (t, r, c) => setAlignment(t, c, 'left', r) },
  { id: 'align-column-center', name: t('action.alignCenter'), icon: lucide('align-center'), run: (t, r, c) => setAlignment(t, c, 'center', r) },
  { id: 'align-column-right', name: t('action.alignRight'), icon: lucide('align-right'), run: (t, r, c) => setAlignment(t, c, 'right', r) },
  { id: 'align-column-none', name: t('action.alignNone'), icon: lucide('remove-formatting'), run: (t, r, c) => setAlignment(t, c, 'none', r) },
];

interface SpreadsheetToTableSettings extends TableOptions {
  /** Turn copied cells into a table on an ordinary paste. */
  convertOnPaste: boolean;
  /** Keep bold, italic, code, strikethrough and links of copied cells. */
  keepFormatting: boolean;
}

const DEFAULT_SETTINGS: SpreadsheetToTableSettings = { convertOnPaste: true, keepFormatting: true, ...DEFAULT_TABLE_OPTIONS };

export default class SpreadsheetToTablePlugin extends Plugin {
  settings: SpreadsheetToTableSettings = { ...DEFAULT_SETTINGS };

  /**
   * Until when a paste counts as "paste as plain text". Ctrl/Cmd+Shift+V
   * fires the same paste event as Ctrl/Cmd+V, so the keydown just before it
   * is the only way to tell them apart.
   */
  private plainPasteUntil = 0;

  async onload() {
    await this.loadSettings();

    this.registerEvent(this.app.workspace.on('editor-paste', (evt, editor) => this.onPaste(evt, editor)));
    this.watchPlainPaste(window);
    this.registerEvent(this.app.workspace.on('window-open', (_popout, win) => this.watchPlainPaste(win)));

    this.addCommand({
      id: 'paste-as-table',
      name: t('command.pasteAsTable'),
      icon: lucide('clipboard-paste'),
      editorCallback: (editor) => {
        void this.pasteAsTable(editor);
      },
    });
    this.addCommand({
      id: 'convert-selection-to-table',
      name: t('command.convertSelection'),
      icon: lucide('table'),
      editorCheckCallback: (checking, editor) => {
        if (!editor.somethingSelected()) return false;
        if (!checking) this.convertSelection(editor);
        return true;
      },
    });
    this.addCommand({
      id: 'copy-table-for-spreadsheet',
      name: t('command.copyForSpreadsheet'),
      icon: lucide('clipboard-copy'),
      editorCheckCallback: (checking, editor) => {
        const rows = this.tableAtCursor(editor);
        if (!rows) return false;
        if (!checking) void this.copyForSpreadsheet(rows);
        return true;
      },
    });

    this.addCommand({
      id: 'insert-csv-file',
      name: t('command.insertCsvFile'),
      icon: lucide('file-spreadsheet'),
      editorCallback: (editor) => {
        const files = this.app.vault.getFiles().filter((file) => /^(csv|tsv)$/i.test(file.extension));
        if (files.length === 0) {
          new Notice(t('notice.noDelimitedFiles'));
          return;
        }
        if (!this.canPlaceTable(editor)) {
          new Notice(t('notice.cannotPlaceTable'));
          return;
        }
        new DelimitedFilePicker(this.app, files, (file) => void this.insertFile(editor, file)).open();
      },
    });
    this.addCommand({
      id: 'copy-table-as-csv',
      name: t('command.copyAsCsv'),
      icon: lucide('clipboard-list'),
      editorCheckCallback: (checking, editor) => {
        const rows = this.tableAtCursor(editor);
        if (!rows) return false;
        if (!checking) void this.copyText(toCsv(rows), rows, t('hint.csv'));
        return true;
      },
    });
    this.addCommand({
      id: 'save-table-as-csv',
      name: t('command.saveAsCsv'),
      icon: lucide('file-down'),
      editorCheckCallback: (checking, editor, ctx) => {
        const rows = this.tableAtCursor(editor);
        if (!rows || !ctx.file) return false;
        if (!checking) void this.saveCsv(rows, ctx.file);
        return true;
      },
    });

    this.addCommand({
      id: 'sort-table-ascending',
      name: t('command.sortAscending'),
      icon: lucide('arrow-down-az'),
      editorCheckCallback: (checking, editor) =>
        this.reshape(checking, editor, (table, column) => ({ ...table, body: sortBody(table.body, column, false) }), 'sorted'),
    });
    this.addCommand({
      id: 'sort-table-descending',
      name: t('command.sortDescending'),
      icon: lucide('arrow-up-za'),
      editorCheckCallback: (checking, editor) =>
        this.reshape(checking, editor, (table, column) => ({ ...table, body: sortBody(table.body, column, true) }), 'sorted'),
    });
    this.addCommand({
      id: 'transpose-table',
      name: t('command.transpose'),
      icon: lucide('arrow-down-up'),
      editorCheckCallback: (checking, editor) => this.reshape(checking, editor, (table) => transpose(table), 'transposed'),
    });

    this.addCommand({
      id: 'copy-table-as-rich-text',
      name: t('command.copyAsRichText'),
      icon: lucide('clipboard-type'),
      editorCheckCallback: (checking, editor) => {
        const table = this.tableToCopy(editor);
        if (!table) return false;
        if (!checking) void this.copyRich(table);
        return true;
      },
    });
    this.addCommand({
      id: 'convert-json-to-table',
      name: t('command.convertJson'),
      icon: lucide('braces'),
      editorCheckCallback: (checking, editor) => {
        if (!editor.somethingSelected()) return false;
        const rows = jsonToRows(editor.getSelection());
        if (!rows) return false;
        if (!checking) this.insertTable(editor, rows);
        return true;
      },
    });

    for (const action of TABLE_ACTIONS) {
      this.addCommand({
        id: action.id,
        name: action.name,
        icon: action.icon,
        editorCheckCallback: (checking, editor) => this.editTable(checking, editor, action),
      });
    }
    this.addCommand({
      id: 'table-tools',
      name: t('command.tableTools'),
      icon: lucide('table-properties'),
      editorCheckCallback: (checking, editor) => {
        if (!this.hasTable(editor)) return false;
        if (!checking) this.openTableTools(editor);
        return true;
      },
    });
    this.registerEvent(
      this.app.workspace.on('editor-menu', (menu, editor) => this.addTableMenu(menu, editor)),
    );

    this.addSettingTab(new SpreadsheetToTableSettingTab(this.app, this));
  }

  /** The context menu: a few quick table actions and a way to the rest. */
  private addTableMenu(menu: Menu, editor: Editor): void {
    if (!this.hasTable(editor)) return;
    menu.addSeparator();
    for (const action of TABLE_ACTIONS.filter((a) => a.menu !== undefined)) {
      menu.addItem((item) =>
        item
          .setSection('table-tools')
          .setTitle(action.menu ?? action.name)
          .setIcon(action.icon)
          .onClick(() => this.editTable(false, editor, action)),
      );
    }
    menu.addItem((item) =>
      item
        .setSection('table-tools')
        .setTitle(t('menu.moreTools'))
        .setIcon('table-properties')
        .onClick(() => this.openTableTools(editor)),
    );
  }

  private openTableTools(editor: Editor): void {
    new TableToolPicker(this.app, (action) => this.editTable(false, editor, action)).open();
  }

  private hasTable(editor: Editor): boolean {
    const lines = this.lines(editor);
    const found = findTable(lines, editor.getCursor().line);
    return found !== null && !inCodeOrFrontmatter(lines.slice(0, found.start + 1).join('\n'));
  }

  /**
   * Applies a row or column action to the table under the cursor, as one
   * edit, so one undo puts it back. The table keeps its quote or callout
   * markers and indentation, and the cursor lands in a sensible cell.
   */
  private editTable(checking: boolean, editor: Editor, action: TableAction): boolean {
    const cursor = editor.getCursor();
    const raw = editor.getValue().split('\n');
    const lines = raw.map(unquote);
    const found = findTable(lines, cursor.line);
    if (!found || inCodeOrFrontmatter(lines.slice(0, found.start + 1).join('\n'))) return false;
    if (checking) return true;

    const markers = raw[found.start].slice(0, raw[found.start].length - lines[found.start].length);
    const indent = /^[ \t]*/.exec(lines[found.start])?.[0] ?? '';
    const cursorLine = lines[cursor.line];
    const column = columnAt(cursorLine, cursor.ch - (raw[cursor.line].length - cursorLine.length));
    const table = readTable(lines.slice(found.start, found.end + 1));
    const row = cursor.line - found.start;
    const outcome = action.run(table, row, Math.min(column, table.header.length - 1));
    if (isError(outcome)) {
      new Notice(outcome.error);
      return true;
    }

    const written = writeTable(outcome.table, this.settings.padColumns);
    const text = written.map((line) => markers + indent + line).join('\n');
    const line = found.start + Math.min(Math.max(outcome.row, 0), written.length - 1);
    const ch = markers.length + indent.length + cellStart(written[Math.min(Math.max(outcome.row, 0), written.length - 1)], outcome.column);
    editor.transaction({
      changes: [{ from: { line: found.start, ch: 0 }, to: { line: found.end, ch: raw[found.end].length }, text }],
      selection: { from: { line, ch } },
    });
    return true;
  }

  /**
   * The table to copy: the one the selection holds, or else the one the
   * cursor is in.
   */
  private tableToCopy(editor: Editor): SourceTable | null {
    if (editor.somethingSelected()) {
      const selected = editor.getSelection().split('\n').map(unquote);
      const found = findTable(selected, 0);
      if (found && found.start === 0) return readTable(selected.slice(0, found.end + 1));
    }
    const lines = this.lines(editor);
    const found = findTable(lines, editor.getCursor().line);
    if (!found || inCodeOrFrontmatter(lines.slice(0, found.start + 1).join('\n'))) return null;
    return readTable(lines.slice(found.start, found.end + 1));
  }

  /**
   * Puts the table on the clipboard as HTML, so Docs, Word or an email
   * pastes a real table, with tab-separated text beside it for anything
   * that only takes text.
   */
  private async copyRich(table: SourceTable): Promise<void> {
    const rows = tableToPlainRows(table);
    const plain = toTsv(rows);
    try {
      if (typeof ClipboardItem === 'undefined') throw new Error('no ClipboardItem');
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([tableToHtml(table)], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
    } catch {
      // Where rich copying is off limits, the text version still goes.
      await this.copyText(plain, rows, t('hint.richFallback'));
      return;
    }
    new Notice(t('notice.copiedRich', { rows: rowsLabel(rows.length) }));
  }

  /**
   * Rewrites the table under the cursor in one edit, so one undo puts it
   * back. Its quote or callout markers and its indentation are kept.
   */
  private reshape(
    checking: boolean,
    editor: Editor,
    change: (table: SourceTable, column: number) => SourceTable,
    verb: 'sorted' | 'transposed',
  ): boolean {
    const cursor = editor.getCursor();
    const raw = editor.getValue().split('\n');
    const lines = raw.map(unquote);
    const found = findTable(lines, cursor.line);
    if (!found || inCodeOrFrontmatter(lines.slice(0, found.start + 1).join('\n'))) return false;
    if (checking) return true;

    const markers = raw[found.start].slice(0, raw[found.start].length - lines[found.start].length);
    const indent = /^[ \t]*/.exec(lines[found.start])?.[0] ?? '';
    const cursorLine = lines[cursor.line];
    const column = columnAt(cursorLine, cursor.ch - (raw[cursor.line].length - cursorLine.length));
    const table = readTable(lines.slice(found.start, found.end + 1));
    const text = writeTable(change(table, column), this.settings.padColumns)
      .map((line) => markers + indent + line)
      .join('\n');

    const from = { line: found.start, ch: 0 };
    const to = { line: found.end, ch: raw[found.end].length };
    if (editor.getRange(from, to) === text) {
      new Notice(t('notice.alreadyInOrder'));
      return true;
    }
    editor.transaction({ changes: [{ from, to, text }] });
    new Notice(t(`notice.${verb}`, { rows: rowsLabel(table.body.length) }));
    return true;
  }

  private async insertFile(editor: Editor, file: TFile): Promise<void> {
    const rows = readDelimitedFile(await this.app.vault.read(file), file.extension);
    if (!rows) {
      new Notice(t('notice.fileEmpty', { file: file.name }));
      return;
    }
    this.insertTable(editor, rows);
    new Notice(t('notice.inserted', { file: file.name, rows: rowsLabel(rows.length) }));
  }

  /**
   * Writes the table to a `.csv` next to the note, named after it, without
   * overwriting anything already there.
   */
  private async saveCsv(rows: Rows, note: TFile): Promise<void> {
    const folder = note.parent && !note.parent.isRoot() ? note.parent.path + '/' : '';
    let path = normalizePath(`${folder}${note.basename}.csv`);
    for (let n = 2; this.app.vault.getAbstractFileByPath(path); n++) {
      path = normalizePath(`${folder}${note.basename} ${n}.csv`);
    }
    await this.app.vault.create(path, toCsv(rows));
    new Notice(t('notice.saved', { rows: rowsLabel(rows.length), path }));
  }

  async loadSettings() {
    // Whatever is on disk was written by some version of this plugin, or
    // edited by hand, so it is merged over the defaults rather than trusted.
    const stored = (await this.loadData()) as Partial<SpreadsheetToTableSettings> | null;
    this.settings = { ...DEFAULT_SETTINGS, ...stored };
    if (!ALIGNMENTS.includes(this.settings.defaultAlign)) this.settings.defaultAlign = 'none';
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  /** Notes a Ctrl/Cmd+Shift+V in this window, before the paste it starts. */
  private watchPlainPaste(win: Window): void {
    this.registerDomEvent(
      win,
      'keydown',
      (evt) => {
        if ((evt.ctrlKey || evt.metaKey) && evt.shiftKey && evt.key.toLowerCase() === 'v') {
          this.plainPasteUntil = Date.now() + 1000;
        }
      },
      { capture: true },
    );
  }

  /**
   * An ordinary paste. Only cells copied from a spreadsheet are taken over;
   * anything else, and anything pasted into code or the frontmatter, is left
   * to Obsidian exactly as before.
   */
  private onPaste(evt: ClipboardEvent, editor: Editor): void {
    if (!this.settings.convertOnPaste || evt.defaultPrevented) return;
    if (Date.now() < this.plainPasteUntil) {
      this.plainPasteUntil = 0;
      return;
    }
    if (editor.listSelections().length !== 1) return;
    const plain = spreadsheetRows(evt.clipboardData?.getData('text/plain') ?? '');
    if (!plain || !this.canPlaceTable(editor)) return;
    const rows = this.settings.keepFormatting ? withFormatting(plain, evt.clipboardData?.getData('text/html')) : plain;

    evt.preventDefault();
    this.insertTable(editor, rows);
  }

  /**
   * Reads the clipboard and inserts it as a table whatever it holds: tabs,
   * commas or semicolons between cells, or one cell per line.
   */
  private async pasteAsTable(editor: Editor): Promise<void> {
    let text = '';
    let html = '';
    try {
      // Reading the items also gives the HTML, which carries bold and links.
      // Where that is refused, the plain text alone still works.
      try {
        for (const item of await navigator.clipboard.read()) {
          if (item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
          if (item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
        }
      } catch {
        text = await navigator.clipboard.readText();
      }
    } catch {
      // Phones and tablets often refuse a plugin the clipboard, or only
      // allow it after a tap the command palette has already used up. A
      // paste the user makes themselves always works, so ask for one.
    }
    if (text === '') {
      new PasteBox(this.app, (pasted, pastedHtml) => this.insertDelimited(editor, pasted, 'pasted', pastedHtml)).open();
      return;
    }
    this.insertDelimited(editor, text, 'clipboard', html);
  }

  private insertDelimited(editor: Editor, text: string, source: 'pasted' | 'clipboard', html = ''): void {
    const read = readAnyDelimited(text);
    if (!read) {
      new Notice(source === 'pasted' ? t('notice.pastedEmpty') : t('notice.clipboardEmpty'));
      return;
    }
    this.insertTable(editor, this.settings.keepFormatting ? withFormatting(read.rows, html) : read.rows);
  }

  private convertSelection(editor: Editor): void {
    const read = readAnyDelimited(editor.getSelection());
    if (!read) {
      new Notice(t('notice.selectionEmpty'));
      return;
    }
    this.insertTable(editor, read.rows);
  }

  /** Whether the cursor is somewhere a table can go. */
  private canPlaceTable(editor: Editor): boolean {
    const from = editor.getCursor('from');
    if (inCodeOrFrontmatter(editor.getRange({ line: 0, ch: 0 }, from))) return false;
    // Pasting into a table that is already there: the cells belong in it, and
    // a second table inside the first would break both.
    return findTable(this.lines(editor), from.line) === null;
  }

  /**
   * Replaces the selection with the table, as one edit, so one undo takes it
   * out again.
   */
  private insertTable(editor: Editor, rows: Rows): void {
    const from = editor.getCursor('from');
    const to = editor.getCursor('to');
    const lastLine = editor.lastLine();
    const text = placeBlock(
      toMarkdownTable(rows, this.settings),
      editor.getLine(from.line).slice(0, from.ch),
      editor.getLine(to.line).slice(to.ch),
      from.line > 0 ? editor.getLine(from.line - 1) : null,
      to.line < lastLine ? editor.getLine(to.line + 1) : null,
    );
    editor.replaceSelection(text);
  }

  /** The note's lines, with quote and callout markers set aside, so a table in a callout is found too. */
  private lines(editor: Editor): string[] {
    return editor.getValue().split('\n').map(unquote);
  }

  private tableAtCursor(editor: Editor): Rows | null {
    const cursor = editor.getCursor();
    const lines = this.lines(editor);
    const table = findTable(lines, cursor.line);
    if (!table) return null;
    if (inCodeOrFrontmatter(lines.slice(0, table.start + 1).join('\n'))) return null;
    return tableRows(lines.slice(table.start, table.end + 1));
  }

  private async copyForSpreadsheet(rows: Rows): Promise<void> {
    await this.copyText(toTsv(rows), rows, t('hint.spreadsheet'));
  }

  private async copyText(text: string, rows: Rows, hint: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Where the clipboard is off limits, as on some phones, hand the text
      // over selected so the system's own Copy takes it.
      new CopyBox(this.app, text).open();
      return;
    }
    const columns = Math.max(...rows.map((row) => row.length));
    new Notice(t('notice.copied', { rows: rowsLabel(rows.length), columns: columnsLabel(columns), hint }));
  }
}

/**
 * A box to paste into, for when the clipboard cannot be read directly.
 * The paste lands here rather than in the note, and whatever came with it
 * is made into a table as soon as it arrives.
 */
class PasteBox extends Modal {
  constructor(app: App, private readonly onText: (text: string, html: string) => void) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t('command.pasteAsTable'));
    this.contentEl.createEl('p', {
      text: t('modal.paste.intro'),
    });
    const box = this.contentEl.createEl('textarea');
    box.rows = 6;
    box.addEventListener('paste', (evt) => {
      const text = evt.clipboardData?.getData('text/plain') ?? '';
      if (text === '') return;
      evt.preventDefault();
      this.finish(text, evt.clipboardData?.getData('text/html') ?? '');
    });
    new Setting(this.contentEl).addButton((button) =>
      button
        .setButtonText(t('modal.paste.submit'))
        .setCta()
        .onClick(() => this.finish(box.value, '')),
    );
    box.focus();
  }

  private finish(text: string, html: string): void {
    this.close();
    this.onText(text, html);
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/** The vault's `.csv` and `.tsv` files, most recently changed first. */
class DelimitedFilePicker extends FuzzySuggestModal<TFile> {
  constructor(
    app: App,
    private readonly files: TFile[],
    private readonly onPick: (file: TFile) => void,
  ) {
    super(app);
    this.setPlaceholder(t('modal.pickFile'));
  }

  getItems(): TFile[] {
    return [...this.files].sort((a, b) => b.stat.mtime - a.stat.mtime);
  }

  getItemText(file: TFile): string {
    return file.path;
  }

  onChooseItem(file: TFile): void {
    this.onPick(file);
  }
}

/** Every table action in a list, for when the context menu only shows a few. */
class TableToolPicker extends FuzzySuggestModal<TableAction> {
  constructor(app: App, private readonly onPick: (action: TableAction) => void) {
    super(app);
    this.setPlaceholder(t('modal.pickAction'));
  }

  getItems(): TableAction[] {
    return TABLE_ACTIONS;
  }

  getItemText(action: TableAction): string {
    return action.name;
  }

  onChooseItem(action: TableAction): void {
    this.onPick(action);
  }
}

/** The table as text, selected, for when it cannot be put on the clipboard. */
class CopyBox extends Modal {
  constructor(app: App, private readonly text: string) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(t('command.copyForSpreadsheet'));
    this.contentEl.createEl('p', {
      text: t('modal.copy.intro'),
    });
    const box = this.contentEl.createEl('textarea');
    box.rows = 6;
    box.readOnly = true;
    box.value = this.text;
    box.focus();
    box.select();
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

const rowsLabel = (n: number): string => (n === 1 ? t('count.rows.one') : t('count.rows.other', { count: n }));
const columnsLabel = (n: number): string => (n === 1 ? t('count.columns.one') : t('count.columns.other', { count: n }));

type SettingKey = Exclude<keyof SpreadsheetToTableSettings, 'defaultAlign'>;

interface SettingRow {
  key: SettingKey;
  name: string;
  desc: string;
}

/**
 * Every setting, described once. Both renderings below are built from this
 * table, so the declarative one and the pre-1.13 fallback cannot drift.
 */
const SETTINGS: SettingRow[] = [
  { key: 'convertOnPaste', name: t('setting.convertOnPaste.name'), desc: t('setting.convertOnPaste.desc') },
  { key: 'keepFormatting', name: t('setting.keepFormatting.name'), desc: t('setting.keepFormatting.desc') },
  { key: 'firstRowIsHeader', name: t('setting.firstRowIsHeader.name'), desc: t('setting.firstRowIsHeader.desc') },
  { key: 'alignNumbers', name: t('setting.alignNumbers.name'), desc: t('setting.alignNumbers.desc') },
  { key: 'padColumns', name: t('setting.padColumns.name'), desc: t('setting.padColumns.desc') },
];

const ALIGN_SETTING = {
  name: t('setting.defaultAlign.name'),
  desc: t('setting.defaultAlign.desc'),
  options: {
    none: t('option.alignNone'),
    left: t('option.alignLeft'),
    center: t('option.alignCenter'),
    right: t('option.alignRight'),
  } as Record<string, string>,
};

class SpreadsheetToTableSettingTab extends PluginSettingTab {
  constructor(app: App, private plugin: SpreadsheetToTablePlugin) {
    super(app, plugin);
  }

  /**
   * The settings, described rather than drawn, so Obsidian 1.13 and later
   * renders them itself and finds them in the settings search. Older
   * versions do not know this method and call `display()` instead.
   */
  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      ...SETTINGS.map((row) => ({
        name: row.name,
        desc: row.desc,
        control: { type: 'toggle' as const, key: row.key, defaultValue: DEFAULT_SETTINGS[row.key] },
      })),
      {
        name: ALIGN_SETTING.name,
        desc: ALIGN_SETTING.desc,
        control: {
          type: 'dropdown' as const,
          key: 'defaultAlign',
          defaultValue: DEFAULT_SETTINGS.defaultAlign,
          options: ALIGN_SETTING.options,
        },
      },
      ...(moreDefinitions() as SettingDefinitionItem[]),
    ];
  }

  getControlValue(key: string): unknown {
    return this.plugin.settings[key as keyof SpreadsheetToTableSettings];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    if (key === 'defaultAlign') {
      this.plugin.settings.defaultAlign = ALIGNMENTS.includes(value as Align) ? (value as Align) : 'none';
    } else {
      Object.assign(this.plugin.settings, { [key]: value === true });
    }
    await this.plugin.saveSettings();
  }

  /** The pre-1.13 rendering; a current Obsidian never calls it. */
  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    for (const row of SETTINGS) {
      new Setting(containerEl)
        .setName(row.name)
        .setDesc(row.desc)
        .addToggle((toggle) => {
          toggle.setValue(this.plugin.settings[row.key]).onChange((value) => this.setControlValue(row.key, value));
        });
    }
    new Setting(containerEl)
      .setName(ALIGN_SETTING.name)
      .setDesc(ALIGN_SETTING.desc)
      .addDropdown((dropdown) => {
        dropdown
          .addOptions(ALIGN_SETTING.options)
          .setValue(this.plugin.settings.defaultAlign)
          .onChange((value) => this.setControlValue('defaultAlign', value));
      });

    renderMore(this.containerEl, (el) => new Setting(el));
  }
}
