import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
function load(file, stubs = {}) {
  const output = ts.transpileModule(read(file), {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    reportDiagnostics: true,
  });
  assert.equal(output.diagnostics.length, 0, file + ' parses');
  const module = { exports: {} };
  new Function('require', 'module', 'exports', output.outputText)(
    name => Object.hasOwn(stubs, name) ? stubs[name] : require(name), module, module.exports
  );
  return module.exports;
}
class NextResponse extends Response {
  static json(value, init) {
    return new NextResponse(JSON.stringify(value), {
      ...init, headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  }
}

const flexible = load('lib/flexible-fields.ts');
const purchase = load('lib/purchase-price.ts');
const shared = load('lib/shared-photo.ts', { './flexible-fields': flexible });
const validation = load('lib/validation.ts', {
  './flexible-fields': flexible, './purchase-price': purchase,
});
const validDates = ['2024-02-29', '2000-02-29', '2026-12-17', '2026-01-01', '9999-12-31'];
const invalidDates = ['', ' ', null, undefined, 20261217, '2025-02-29', '1900-02-29', '2100-02-29',
  '2026-04-31', '2026-00-10', '2026-13-01', '2026-01-00', '2026-1-01', '26-12-17',
  '2026/12/17', '2026-12-17T00:00:00Z', '조사 중', '0000-01-01'];
const oldTimezone = process.env.TZ;
try {
  for (const timezone of ['UTC', 'Asia/Seoul', 'America/Los_Angeles']) {
    process.env.TZ = timezone;
    for (const date of validDates) assert.equal(validation.surveyDateSchema.parse(date), date, timezone);
    for (const date of invalidDates) assert.equal(validation.surveyDateSchema.safeParse(date).success, false, String(date));
  }
} finally {
  if (oldTimezone === undefined) delete process.env.TZ;
  else process.env.TZ = oldTimezone;
}
const minimumItem = { organization: 'CBGC', management_no: 'A-1' };
assert.equal(validation.itemSchema.parse(minimumItem).survey_date, undefined, 'Old clients keep the field absent');
assert.equal(validation.itemSchema.parse({ ...minimumItem, survey_date: '' }).survey_date, null);
assert.equal(validation.itemSchema.parse({ ...minimumItem, survey_date: null }).survey_date, null);
assert.equal(validation.itemSchema.parse({ ...minimumItem, survey_date: ' 2024-02-29 ' }).survey_date, '2024-02-29');

let admin = false;
let databaseCalls = [];
let updatedCount = 2;
const route = load('app/api/items/bulk-survey-date/route.ts', {
  'next/server': { NextResponse },
  '@/lib/auth': { isAdmin: async () => admin },
  '@/lib/validation': validation,
  '@/lib/db': { updateSurveyDateForOrg: async (...args) => { databaseCalls.push(args); return updatedCount; } },
});
const request = body => new Request('https://test.invalid/api/items/bulk-survey-date', {
  method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});
const payload = { organization: 'CBGC', survey_date: '2024-02-29' };
assert.equal((await route.PATCH(request(payload))).status, 401);
assert.equal(databaseCalls.length, 0, 'Unauthenticated requests never touch the database');
admin = true;
assert.equal((await route.PATCH(new Request('https://test.invalid', { method: 'PATCH', body: '{' }))).status, 400);
for (const body of [null, {}, { ...payload, organization: 'OTHER' }, { ...payload, organization: '' },
  ...invalidDates.map(survey_date => ({ ...payload, survey_date }))]) {
  assert.equal((await route.PATCH(request(body))).status, 400, JSON.stringify(body));
}
assert.equal(databaseCalls.length, 0, 'Invalid dates and organizations never touch the database');
let response = await route.PATCH(request({ organization: ' cbgc ', survey_date: ' 2024-02-29 ' }));
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { updated: 2 });
assert.equal(response.headers.get('cache-control'), 'private, no-store');
assert.deepEqual(databaseCalls.at(-1), ['CBGC', '2024-02-29']);
updatedCount = 0;
response = await route.PATCH(request({ ...payload, organization: 'cbckl' }));
assert.equal(response.status, 200);
assert.deepEqual(await response.json(), { updated: 0 });
assert.deepEqual(databaseCalls.at(-1), ['CBCKL', '2024-02-29']);

// Exercise the real PATCH parser: old tabs omit the field, explicit blanks clear
// it, and an in-flight bulk update must not be overwritten by an earlier read.
let savedDate = '2026-12-17';
let pendingBulkDate;
let patched;
const itemRoutes = load('app/api/items/[id]/route.ts', {
  'next/server': { NextResponse },
  '@vercel/blob': { del: async () => {} },
  '@/lib/auth': { isAdmin: async () => admin },
  '@/lib/validation': validation,
  '@/lib/shared-photo': shared,
  '@/lib/db': {
    getItem: async () => ({ ...minimumItem, survey_date: savedDate, photo_url: null }),
    updateItem: async (id, value) => {
      patched = value;
      if (pendingBulkDate) savedDate = pendingBulkDate;
      if (value.survey_date !== undefined) savedDate = value.survey_date;
      return { id, ...value, survey_date: savedDate };
    },
  },
});
const context = { params: Promise.resolve({ id: 'aaaaaaaa-0000-4000-8000-000000000001' }) };
response = await itemRoutes.PATCH(request({ item_name: '수정된 물품' }), context);
assert.equal(response.status, 200);
assert.equal(patched.survey_date, undefined);
assert.equal((await response.json()).item.survey_date, '2026-12-17');
pendingBulkDate = '2026-12-18';
response = await itemRoutes.PATCH(request({ item_name: '이전 탭의 수정' }), context);
assert.equal((await response.json()).item.survey_date, '2026-12-18', 'Concurrent bulk date survives an omitted field');
pendingBulkDate = undefined;
for (const value of ['', null, '2024-02-29']) {
  response = await itemRoutes.PATCH(request({ survey_date: value }), context);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).item.survey_date, value || null);
}
assert.equal((await itemRoutes.PATCH(request({ survey_date: '2025-02-29' }), context)).status, 400);

// Capture the real DB statements. This adapter does not open any connection or
// emulate SQL: assertions check parameter boundaries, scope and date rendering.
const statements = [];
let returnedRows = [];
const fixture = { ...validation.itemSchema.parse(minimumItem), id: 'item-id', public_id: 'public-id',
  survey_date: '2026-12-17', created_at: 'created', updated_at: 'updated' };
const sql = async (strings, ...values) => {
  const query = strings.reduce((result, text, index) => result + (index ? '$' + index : '') + text, '').trim();
  statements.push({ query, values });
  if (/^SELECT inventory_items\.\*/.test(query)) return [fixture];
  if (/^UPDATE inventory_items/.test(query)) return returnedRows;
  return [];
};
sql.query = async () => [];
const db = load('lib/db.ts', {
  'server-only': {},
  './flexible-fields': flexible,
  './purchase-price': purchase,
  '@neondatabase/serverless': { neon: () => sql },
  '@/lib/lifecycle': { SYNC_LIFE_STATUS_SQL: 'status reconciliation' },
});
const previousUrl = process.env.DATABASE_URL;
try {
  process.env.DATABASE_URL = 'postgresql://test.invalid/no-network';
  returnedRows = [{ id: 'one' }, { id: 'two' }];
  assert.equal(await db.updateSurveyDateForOrg('CBGC', '2024-02-29'), 2);
  const bulk = statements.at(-1);
  assert.match(bulk.query, /^UPDATE inventory_items SET survey_date = \$1::date, updated_at = NOW\(\)\s+WHERE organization = \$2 AND survey_date IS DISTINCT FROM \$3::date\s+RETURNING id$/);
  assert.deepEqual(bulk.values, ['2024-02-29', 'CBGC', '2024-02-29']);
  const setup = statements.filter(({ query }) => /^ALTER TABLE inventory_items/.test(query));
  assert(setup.some(({ query }) => /ADD COLUMN IF NOT EXISTS survey_date DATE/.test(query)));
  returnedRows = [];
  assert.equal(await db.updateSurveyDateForOrg('CBCKL', '2026-12-17'), 0);
  assert.equal(statements.at(-1).values[1], 'CBCKL');
  const beforeInvalid = statements.length;
  await assert.rejects(db.updateSurveyDateForOrg('CBGC', '2025-02-29'), /조사 일자/);
  assert.equal(statements.length, beforeInvalid, 'Invalid internal calls never issue SQL');

  const listed = await db.listItems('CBGC');
  assert.equal(listed[0].survey_date, '2026-12-17');
  assert.match(statements.at(-1).query, /TO_CHAR\(survey_date, 'YYYY-MM-DD'\) AS survey_date/);
  assert.equal((await db.getItem('item-id')).survey_date, '2026-12-17');
  assert.match(statements.at(-1).query, /TO_CHAR\(survey_date, 'YYYY-MM-DD'\) AS survey_date/);

  for (const value of [undefined, null, '2024-02-29']) {
    await db.updateItem('item-id', { ...validation.itemSchema.parse(minimumItem), survey_date: value });
    const patch = statements.at(-1);
    const match = patch.query.match(/survey_date = CASE WHEN \$(\d+) THEN survey_date ELSE \$(\d+)::date END/);
    assert(match, 'Omitted individual updates retain the live column value atomically');
    assert.equal(patch.values[Number(match[1]) - 1], value === undefined);
    assert.equal(patch.values[Number(match[2]) - 1], value ?? null);
    assert.match(patch.query, /WHERE id = \$\d+ RETURNING id$/);
  }

  await db.createItem(validation.itemSchema.parse(minimumItem));
  const insert = statements.findLast(({ query }) => /^INSERT INTO inventory_items/.test(query));
  const columns = insert.query.match(/INSERT INTO inventory_items\s*\(([^)]+)\)/)[1].split(',').map(value => value.trim());
  assert.equal(insert.values[columns.indexOf('survey_date')], null, 'New items default to no survey date');
} finally {
  if (previousUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = previousUrl;
}

const migration = read('database/migrations/003-survey-date.sql').trim();
assert.equal(migration, 'ALTER TABLE public.inventory_items ADD COLUMN IF NOT EXISTS survey_date DATE;');
assert.match(read('database/schema.sql'), /survey_date DATE/);
const excel = load('lib/excel-import.ts', { './flexible-fields': flexible, './purchase-price': purchase });
assert(!Object.values(excel.IMPORT_COLUMNS).includes('survey_date'));
assert(!/\bsurvey_date\b/.test(excel.UPDATE_IMPORT_SQL), 'Excel updates never assign or clear the survey date');
assert(!/\bsurvey_date\b/.test(excel.INSERT_IMPORT_SQL), 'Excel-created rows use the nullable default');

console.log('Survey-date tests passed: authentication, organization/date validation, leap years, timezone-safe reads, bulk SQL scope/count, optional-field/concurrent-update preservation, nullable create, additive migration, and Excel preservation.');
