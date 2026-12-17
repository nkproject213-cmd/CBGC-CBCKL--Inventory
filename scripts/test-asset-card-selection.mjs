import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib');
const cache = new Map();
function load(file) {
  const full = path.join(root, file + '.ts');
  if (cache.has(full)) return cache.get(full);
  const result = ts.transpileModule(fs.readFileSync(full, 'utf8'), {
    fileName: full,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    reportDiagnostics: true,
  });
  assert.equal(result.diagnostics?.length || 0, 0, 'TypeScript parse: ' + file);
  const module = { exports: {} };
  new Function('require', 'module', 'exports', result.outputText)(
    name => name.startsWith('./') ? load(name.slice(2)) : require(name), module, module.exports,
  );
  cache.set(full, module.exports);
  return module.exports;
}

const { selectAssetCardItems } = load('asset-card-selection');
const cards = load('asset-cards');
const template = await cards.loadCardTemplate();
function fixture(id, organization, number) {
  return Object.freeze({
    id, public_id: 'public-' + id, organization, management_no: `${organization}-${number}`,
    item_type: '책상', item_name: `선택 확인 물품 ${number}`, model_name: null,
    acquired_date: '2026-01-01', survey_date: null, purchase_price: 100000, useful_life_years: 5,
    manager_main: '홍길동', manager_sub: '김영희', storage_location: '사무실', accessories: null,
    specification: null, classification_no: null, identification_no: null, photo_url: null,
    unit: '개', quantity: 1, item_status: '정상', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  });
}
const first = fixture('gc-1', 'CBGC', '001');
const second = fixture('gc-2', 'CBGC', '002');
const third = fixture('gc-3', 'CBGC', '003');
const other = fixture('ckl-1', 'CBCKL', '101');
const duplicate = Object.freeze({ ...second, management_no: 'CBGC-999', item_name: '중복 응답' });
const items = Object.freeze([first, other, second, duplicate, third]);
const requested = Object.freeze([third.id, first.id, third.id]);
const before = JSON.stringify({ items, requested });
const ids = rows => rows.map(item => item.id);

assert.deepEqual(ids(selectAssetCardItems(items, 'CBGC', [second.id])), [second.id]);
assert.deepEqual(ids(selectAssetCardItems(items, 'CBGC', requested)), [first.id, third.id], 'Keep fetched order and deduplicate selection');
assert.deepEqual(ids(selectAssetCardItems(items, 'CBGC', null)), [first.id, second.id, third.id]);
assert.deepEqual(ids(selectAssetCardItems(items, 'CBCKL', null)), [other.id]);
assert.deepEqual(selectAssetCardItems(items, 'CBGC', []), [], 'Empty selection must never expand to all items');
assert.deepEqual(selectAssetCardItems(items, 'CBGC', ['removed-id']), [], 'Removed selection must never expand to all items');
assert.deepEqual(ids(selectAssetCardItems(items, 'CBGC', ['removed-id', second.id])), [second.id], 'Only surviving selected IDs are returned');
assert.deepEqual(ids(selectAssetCardItems(items, 'CBGC', [other.id, second.id])), [second.id], 'Mixed organization IDs stay scoped');
assert.deepEqual(selectAssetCardItems(items, 'CBCKL', [first.id, second.id]), []);
assert.deepEqual(selectAssetCardItems([], 'CBGC', null), []);
assert.deepEqual(ids(selectAssetCardItems([other, { ...other, organization: 'CBGC' }], 'CBGC', [other.id])), [other.id], 'Wrong-organization rows do not reserve a duplicate ID');
assert.equal(JSON.stringify({ items, requested }), before, 'Items and requested ID list remain unchanged');

async function workbookFor(selection) {
  const targets = selectAssetCardItems(items, 'CBGC', selection);
  cards.validateCardItems(targets);
  const chunks = [];
  const writer = new cards.AssetCardWorkbook(template, { write: async bytes => chunks.push(bytes) });
  for (const item of targets) await writer.add(item, null);
  await writer.finish();
  const bytes = Buffer.concat(chunks);
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(bytes);
  assert.equal(Object.keys(zip.files).filter(name => /^xl\/worksheets\/sheet\d+\.xml$/.test(name)).length, targets.length);
  return workbook;
}
const single = await workbookFor([second.id]);
assert.equal(single.worksheets.length, 1, 'One checked item generates exactly one worksheet');
assert.equal(single.worksheets[0].name, 'CB-2');
assert.equal(single.worksheets[0].getCell('C6').value, second.management_no);
assert.equal(single.worksheets[0].pageSetup.fitToHeight, 1);
assert(!single.getWorksheet('CB-1'));
assert(!single.getWorksheet('CB-3'));

const multiple = await workbookFor(requested);
assert.deepEqual(multiple.worksheets.map(sheet => sheet.getCell('C6').value), [first.management_no, third.management_no]);
const all = await workbookFor(null);
assert.deepEqual(all.worksheets.map(sheet => sheet.getCell('C6').value), [first.management_no, second.management_no, third.management_no]);
assert.equal(JSON.stringify({ items, requested }), before, 'Workbook generation does not mutate the selection inputs');
console.log('Asset-card selection tests passed: one checked item / one worksheet, multiple selections, explicit all versus empty, removed IDs, organization isolation, deduplication, input immutability and real XLSX roundtrips.');
