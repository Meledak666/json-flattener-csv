import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

// Flatten nested JSON objects to a dotted-column CSV table, least CPU wins.
// Architecture, chosen by measurement against dict/Map/scanner variants:
// one JSON.parse, a path trie of null-prototype dictionaries (a dotted key
// and the same nested path merge into one node, so they share a column),
// each row kept as flat [columnIndex, cellText] pairs, then output adapted
// to density: sparse tables emit cached comma runs between touched cells,
// dense tables fill a cell array and join it.
const file = readdirSync('/input')[0];
const rowsIn = JSON.parse(readFileSync('/input/' + file, 'utf8'));
const NEEDS_QUOTE = /[",\n\r]/;
const quoted = (s) => NEEDS_QUOTE.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;

const root = { kids: Object.create(null), idx: -1, name: '' };
const byName = Object.create(null);
const cols = [];
const rows = new Array(rowsIn.length);

function walk(obj, node, row) {
  for (const k in obj) {
    const v = obj[k];
    let kid = node.kids[k];
    if (kid === undefined) {
      const name = node.name ? node.name + '.' + k : k;
      kid = byName[name];
      if (kid === undefined) {
        kid = { kids: Object.create(null), idx: -1, name };
        byName[name] = kid;
      }
      node.kids[k] = kid;
    }
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      walk(v, kid, row);
    } else {
      if (kid.idx < 0) { kid.idx = cols.length; cols.push(kid.name); }
      if (v === null) row.push(kid.idx, '');
      else {
        const t = typeof v;
        row.push(kid.idx,
          t === 'string' ? quoted(v)
          : t === 'number' ? '' + v
          : t === 'boolean' ? (v ? 'true' : 'false')
          : quoted(JSON.stringify(v)));
      }
    }
  }
}
for (let r = 0; r < rowsIn.length; r++) {
  const row = [];
  rows[r] = row;
  walk(rowsIn[r], root, row);
}

// Header order is JavaScript's default string sort (UTF-16 code units).
const order = cols.map((_, i) => i).sort((a, b) => cols[a] < cols[b] ? -1 : 1);
const rank = new Int32Array(cols.length);
for (let j = 0; j < order.length; j++) rank[order[j]] = j;
const ncol = order.length;

let totalCells = 0;
for (const row of rows) totalCells += row.length / 2;
const sparse = ncol > 0 && totalCells * 4 < ncol * rows.length;

const parts = [order.map((i) => quoted(cols[i])).join(','), '\n'];
if (sparse) {
  const commas = [''];
  for (let i = 1; i <= ncol; i++) commas.push(commas[i - 1] + ',');
  const scratch = new Array(ncol);
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const touched = [];
    for (let i = 0; i < row.length; i += 2) {
      const j = rank[row[i]];
      scratch[j] = row[i + 1];
      touched.push(j);
    }
    touched.sort((x, y) => x - y);
    let pos = 0;
    for (const j of touched) {
      if (j > pos) parts.push(commas[j - pos]);
      parts.push(scratch[j]);
      pos = j;
    }
    if (ncol - 1 > pos) parts.push(commas[ncol - 1 - pos]);
    parts.push('\n');
  }
} else {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const cells = new Array(ncol).fill('');
    for (let i = 0; i < row.length; i += 2) cells[rank[row[i]]] = row[i + 1];
    parts.push(cells.join(','), '\n');
  }
}
writeFileSync('/output/' + file.replace(/\.in$/, '.out'), parts.join(''));
