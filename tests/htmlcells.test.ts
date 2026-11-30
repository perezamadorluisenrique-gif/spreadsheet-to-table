import { test } from 'node:test';
import assert from 'node:assert/strict';

import { htmlToRows, withFormatting } from '../src/htmlcells.ts';

const plain = [
  ['Name', 'Site'],
  ['Apple', 'x'],
];

test('keeps bold, italic and links from an Excel style table', () => {
  const html = '<table><tr><th><b>Name</b></th><th>Site</th></tr><tr><td><i>Apple</i></td><td><a href="https://a.com/p">x</a></td></tr></table>';
  assert.deepEqual(withFormatting(plain, html), [
    ['**Name**', 'Site'],
    ['*Apple*', '[x](https://a.com/p)'],
  ]);
});

test('reads the styled spans Google Sheets uses', () => {
  const html =
    '<google-sheets-html-origin><table><tbody><tr><td><span style="font-weight:bold;">Name</span></td><td><span style="font-style:italic;text-decoration:line-through;">Site</span></td></tr>' +
    '<tr><td>Apple</td><td>x</td></tr></tbody></table>';
  assert.deepEqual(withFormatting(plain, html)[0], ['**Name**', '*~~Site~~*']);
});

test('a bold wrapper with normal weight, as Google Docs adds, is not bold', () => {
  const html = '<table><tr><td><b style="font-weight:normal">Name</b></td><td>Site</td></tr><tr><td>Apple</td><td>x</td></tr></table>';
  assert.equal(withFormatting(plain, html), plain);
});

test('keeps spaces outside the marks', () => {
  const html = '<table><tr><td>a <b> Name </b> b</td></tr></table>';
  assert.deepEqual(htmlToRows(html)?.rows, [['a **Name** b']]);
});

test('unsafe link targets are dropped, the text stays', () => {
  const html = '<table><tr><td><a href="javascript:alert(1)">x</a></td></tr></table>';
  assert.deepEqual(htmlToRows(html)?.rows, [['x']]);
  assert.equal(htmlToRows(html)?.formatted, false);
});

test('decodes entities and turns line breaks into newlines', () => {
  const html = '<table><tr><td>a &amp; b<br>c&nbsp;d &#65;</td></tr></table>';
  assert.deepEqual(htmlToRows(html)?.rows, [['a & b\nc d A']]);
});

test('spreads merged cells over the grid', () => {
  const html = '<table><tr><td colspan="2"><b>Wide</b></td></tr><tr><td rowspan="2">A</td><td>B</td></tr><tr><td>C</td></tr></table>';
  assert.deepEqual(htmlToRows(html)?.rows, [
    ['**Wide**', ''],
    ['A', 'B'],
    ['', 'C'],
  ]);
});

test('without formatting, or with another shape, the plain rows are returned as they are', () => {
  assert.equal(withFormatting(plain, '<table><tr><td>Name</td><td>Site</td></tr><tr><td>Apple</td><td>x</td></tr></table>'), plain);
  assert.equal(withFormatting(plain, '<table><tr><td><b>Name</b></td></tr></table>'), plain);
  assert.equal(withFormatting(plain, '<table><tr><td><b>Other</b></td><td>Site</td></tr><tr><td>Apple</td><td>x</td></tr></table>'), plain);
  assert.equal(withFormatting(plain, '<p>no table</p>'), plain);
  assert.equal(withFormatting(plain, ''), plain);
  assert.equal(withFormatting(plain, null), plain);
});

test('a table inside a table is not read', () => {
  assert.equal(htmlToRows('<table><tr><td><table><tr><td>x</td></tr></table></td></tr></table>'), null);
});

test('code, with backticks inside, stays one code span', () => {
  const html = '<table><tr><td><code>a`b</code></td></tr></table>';
  assert.deepEqual(htmlToRows(html)?.rows, [['`` a`b ``']]);
});
