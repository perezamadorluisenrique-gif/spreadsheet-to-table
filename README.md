# Spreadsheet to Table

Copy cells in Excel or Google Sheets, press **Ctrl+V** in your note, and get a real table, with your first row as its header.

[![Install free](https://raw.githubusercontent.com/perezamadorluisenrique-gif/spreadsheet-to-table/main/docs/install-free.svg)](https://obsidian.md/plugins?id=spreadsheet-to-table)

![Cells copied from a spreadsheet are pasted into a note, become a table with a header row and right-aligned numbers, and are then sorted by price](https://raw.githubusercontent.com/perezamadorluisenrique-gif/spreadsheet-to-table/main/docs/cover.gif)

**Start here:** there is nothing to set up. Copy some cells and paste them. To sort, add a row or align a column, right-click inside the table and choose **Table: more tools...**.

## Why not just paste?

- **Your header stays a header.** Obsidian also makes a table, but with an empty header row and your real one pushed into the body.
- **It keeps going after the paste.** Sort by a column, move rows, insert a CSV file, turn rows into columns, and copy the table back out for Excel, Word or an email.
- **It leaves your other pastes alone.** Only cells from a spreadsheet are converted, and one undo takes the table out again. Nothing leaves your computer.

Free and open source, on desktop and mobile.

By the same author: [35 more free plugins](https://perezamadorluisenrique-gif.github.io/catalog/) and [a small shop](https://plugins.bolsterfy.com/obsidian-plugins?ref=readme-top-spreadsheet-to-table).

## Example

Copied from the spreadsheet (a tab between cells):

```text
Name    Qty   Price
Apple   3     1.20
Pear    10    0.5
```

Pasted into the note:

```markdown
| Name  | Qty | Price |
| ----- | --: | ----: |
| Apple |   3 |  1.20 |
| Pear  |  10 |   0.5 |
```

## What it keeps

Obsidian already turns a pasted spreadsheet selection into a table, but the
table it makes has an **empty header row**, with your real header pushed down
into the body. Text that only has tabs between the cells, from a terminal, a
CSV file or a chat window, is not converted at all. Spreadsheet to Table
handles both, and:

- keeps **bold**, *italic*, `code`, ~~strikethrough~~ and links from the copied cells (Excel, Google Sheets, web tables), not just their text;
- escapes a `|` inside a cell, which would otherwise split it in two;
- keeps a line break inside a cell as `<br>`, instead of breaking the row;
- right-aligns columns of numbers — `1,234.50`, `12%`, `$40`, `(7)` — and lines
  the columns up in the editor;
- keeps the table inside the callout, quote or list item you paste it into,
  repeating the `>` on every line or indenting it to the item.

## Commands

| Command | What it does |
|---|---|
| Paste as table | Reads the clipboard as a table whatever separates the cells: tabs, commas or semicolons, or one cell per line. |
| Convert selection to table | The same, for text already in the note, such as a pasted block of CSV. |
| Copy table for a spreadsheet | Copies the table under the cursor as tab-separated text. Paste it into any spreadsheet and each cell lands in its own cell. |
| Insert CSV file as table | Picks a `.csv` or `.tsv` file in your vault and inserts it as a table at the cursor. Files separated by semicolons, as European spreadsheets save them, work too. |
| Copy table as CSV | Copies the table under the cursor as comma-separated text, quoted where a cell needs it. |
| Save table as CSV file | Writes the table under the cursor to a `.csv` file next to the note, named after it. Nothing already there is overwritten. |
| Sort table by this column, ascending / descending | Sorts the rows of the table under the cursor by the column the cursor is in. Numbers sort as numbers (`1,234.50`, `12%`, `$40`, `(7)`), text sorts naturally (`item 9` before `item 10`, case aside), and empty cells go last. The header stays on top. |
| Transpose table (swap rows and columns) | The first column becomes the header row, and each row a column. |
| Copy table as rich text | Copies the table (or the table in your selection) as a real HTML table, plus tab-separated text. It pastes as a table in Google Docs, Word or an email, with **bold**, *italic*, `code` and links kept, the header row as header cells and column alignment. Falls back to plain text where the clipboard won't take HTML. The note is not changed. |
| Convert JSON array to table | Turns a selected JSON array of objects (or of arrays) into a table: the keys are the header, a missing key leaves an empty cell, nested values stay as compact JSON. |
| Insert row above / below, Delete row, Move row up / down | Edit the row under the cursor. The header row can't be deleted, moved or have a row inserted above it, and the only body row can't be deleted. |
| Insert column left / right, Delete column, Move column left / right | Edit the column under the cursor. The last column can't be deleted. Alignment travels with the column. |
| Align column left / center / right, Clear column alignment | Sets the alignment of the column under the cursor. |
| Table tools | Opens a searchable list of all the table actions above, for phones and tablets. |

Every row and column action is one edit (one undo), keeps the table inside its
callout, quote or list item, lines the columns up per your settings, and leaves
the cursor in the cell you'd expect. They are commands, so they work in source
mode and Live Preview, and every command has an icon, so you can put them on
the mobile toolbar (**Settings → Mobile → Manage toolbar options**). Right-click
inside a table in the editor for the quick ones (insert row below, insert column
right, delete row, delete column) and **Table: more tools...**.

None has a hotkey by default; assign one in **Settings → Hotkeys**.

## When it leaves a paste alone

An ordinary paste is only converted when it clearly came from a spreadsheet:
at least two rows and two columns, a tab between cells, the same number of
cells on every row. Everything else pastes exactly as before. It also never
converts:

- with **Ctrl/Cmd+Shift+V**, which pastes the plain text as usual;
- inside a code block, inside the frontmatter, or inside an existing table;
- text indented with tabs, such as code, where the first column is empty.

A converted paste is one edit, so a single **undo** takes the table out again.

## Settings

| Setting | Default | |
|---|---|---|
| Convert on paste | On | Off leaves ordinary pastes to Obsidian; use **Paste as table** instead. |
| First row is the header | On | Off leaves the header row empty, as Obsidian does. |
| Keep formatting | On | Keeps bold, italic, code, strikethrough and links of copied cells. Off pastes plain text only. |
| Right-align numbers | On | A column is right-aligned when every cell below the header is a number. |
| Line up columns | On | Off writes compact tables with no padding. |
| Default column alignment | None | Alignment of columns that are not numbers when text is converted. Number columns still follow *Right-align numbers*. |

## Coming from Excel to Markdown Table

This plugin does the same job and adds CSV and semicolon input, converting a
selection, and copying a table back out to a spreadsheet. Pastes that carry no
HTML, such as tab-separated text from a terminal, are converted too. Disable
the old plugin before enabling this one, or both will try to handle the same
paste.

## More plugins by Siulved54

Free, like this one:

- **[Dataview to Bases](https://obsidian.md/plugins?id=dataview-to-bases)**: Convert Dataview queries into Bases blocks, and see which queries in your vault can be converted.
- **[Line Editing Commands](https://obsidian.md/plugins?id=line-editing-commands)**: Duplicate, join, sort and reverse lines, insert blank lines and jump to a line number, with multi-cursor support.
- **[Book Studio](https://obsidian.md/plugins?id=book-studio)**: Turn notes into a print-ready paperback PDF and an EPUB 3, entirely on your device.

[All 36 free plugins, with demos](https://perezamadorluisenrique-gif.github.io/catalog/)

### The shop

[![Visit the shop](https://raw.githubusercontent.com/perezamadorluisenrique-gif/spreadsheet-to-table/main/docs/shop.svg)](https://plugins.bolsterfy.com/obsidian-plugins?ref=readme-spreadsheet-to-table)

Spreadsheet to Table is free and complete: it has no paid version. The shop sells optional extras for some of my other plugins, one payment each, no subscription. [Book Studio Pro](https://plugins.bolsterfy.com/plugins/book-studio-pro?ref=readme-spreadsheet-to-table) lays out a book ready to print, [Update Radar Pro](https://plugins.bolsterfy.com/plugins/update-radar-pro?ref=readme-spreadsheet-to-table) takes your plugins back to a day that worked, and there are ready-made vaults for [a book](https://plugins.bolsterfy.com/plugins/kdp-book-vault?ref=readme-spreadsheet-to-table) or [a thesis](https://plugins.bolsterfy.com/plugins/thesis-report-vault?ref=readme-spreadsheet-to-table).

The settings tab ends with a short version of this list. It is fixed text: it loads nothing and sends nothing.

Follow new plugins and updates on X: [@luenpereza](https://x.com/luenpereza)

## Languages

**Interface languages:** English, 简体中文, 日本語, 한국어, Español, Deutsch, Français, Português (Brasil) and Русский, following Obsidian's language setting. A translation that reads wrong? [Open an issue](https://github.com/perezamadorluisenrique-gif/spreadsheet-to-table/issues/new/choose) with the text and what it should say.

## Installing

Open **Settings → Community plugins → Browse**, search for "Spreadsheet to Table", then install and enable it.

To install it by hand, download `main.js` and `manifest.json` from the latest
[release](https://github.com/perezamadorluisenrique-gif/spreadsheet-to-table/releases)
into `<vault>/.obsidian/plugins/spreadsheet-to-table/`, reload Obsidian and
enable the plugin.

## Privacy

Everything happens in the editor. The plugin makes no network requests and
reads the clipboard only when you paste or run **Paste as table**.

## License

[MIT](LICENSE)
