const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const ts = require('typescript');
const { createClient } = require('@libsql/client');
const { drizzle } = require('drizzle-orm/libsql');
const { getTableConfig } = require('drizzle-orm/sqlite-core');
const { eq } = require('drizzle-orm');

// Execute the actual TypeScript routes against an isolated temporary database.
// Only the session provider and Next's JSON response adapter are substituted.
const root = path.resolve(__dirname, '..');
const loaded = new Map();
let activeUser = 'member';
const fixtureDir = process.env.CDB_TEST_DB_DIR || fs.mkdtempSync(path.join(os.tmpdir(), 'cdb-permissions-'));
let db, client, companyRoute, companyListRoute, historyRoute, collaborationRoute, bulkRoute, permissionRoute, rbac;
function load(filename) {
  filename = path.resolve(root, filename);
  if (!fs.existsSync(filename)) filename += '.ts';
  if (loaded.has(filename)) return loaded.get(filename).exports;
  const module = { exports: {} };
  loaded.set(filename, module);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true }
  }).outputText;
  const localRequire = id => {
    if (id === '@/lib/db') return { db };
    if (id === '@/lib/auth') return { auth: { api: { getSession: async () => activeUser ? { user: { id: activeUser } } : null } } };
    if (id === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
    if (id.startsWith('@/')) return load('src/' + id.slice(2));
    if (id.startsWith('.')) return load(path.relative(root, path.resolve(path.dirname(filename), id)));
    return require(id);
  };
  new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
  return module.exports;
}
const schema = load('src/db/schema.ts');
const tableNames = ['companies', 'projects', 'people', 'appUsers', 'projectMembers', 'collaborations'];
const request = body => new Request('http://localhost/api/test', {
  method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
});
const params = id => ({ params: Promise.resolve({ id: String(id) }) });
const company = async id => (await db.select().from(schema.companies).where(eq(schema.companies.id, id)))[0];
const row = async id => (await db.select().from(schema.collaborations).where(eq(schema.collaborations.id, id)))[0];
const fullEdit = changes => ({
  companyId: 1, projectId: 1, contactId: 11, responsible: 'FR Member',
  contacted: false, letter: false, meeting: false, successful: false,
  contactInFuture: false, priority: 'Low', amount: 100, type: 'Financial',
  comment: 'Original 1', ...changes
});
const bulk = body => bulkRoute.PUT(request({ projectId: 1, ids: [1, 5], ...body }));

before(async () => {
  client = createClient({ url: pathToFileURL(path.join(fixtureDir, 'test.sqlite')).href });
  db = drizzle(client, { schema });
  for (const name of tableNames) {
    const table = getTableConfig(schema[name]);
    const columns = table.columns.map(c => `"${c.name}" ${c.getSQLType()}${c.primary ? ' PRIMARY KEY' : ''}${c.notNull ? ' NOT NULL' : ''}`).join(', ');
    await client.execute(`CREATE TABLE "${table.name}" (${columns})`);
  }
  rbac = load('src/lib/rbac.ts');
  companyRoute = load('src/app/api/companies/[id]/route.ts');
  companyListRoute = load('src/app/api/companies/route.ts');
  historyRoute = load('src/app/api/collaborations/route.ts');
  collaborationRoute = load('src/app/api/collaborations/[id]/route.ts');
  bulkRoute = load('src/app/api/collaborations/bulk/route.ts');
  permissionRoute = load('src/app/api/permissions/route.ts');
});

beforeEach(async () => {
  activeUser = 'member';
  for (const name of tableNames) await client.execute(`DELETE FROM "${getTableConfig(schema[name]).name}"`);
  const now = new Date().toISOString();
  await db.insert(schema.appUsers).values([
    ['member', 'FR Member', false], ['other', 'Other Member', false],
    ['lead', 'Project Lead', false], ['crosslead', 'Other Lead', false], ['admin', 'Admin', true], ['locked', 'Locked', false]
  ].map(([id, fullName, isAdmin]) => ({ id, fullName, email: `${id}@example.test`, isAdmin, isLocked: id === 'locked', createdAt: now, updatedAt: now })));
  await db.insert(schema.projects).values([1, 2, 3].map(id => ({ id, name: `Project ${id}` })));
  await db.insert(schema.companies).values([1, 2, 3, 4, 5].map(id => ({ id, name: `Company ${id}`, comment: `Company comment ${id}` })));
  await db.insert(schema.people).values([1, 2, 3, 4, 5].map(id => ({ id: id * 10 + 1, companyId: id, name: `Contact ${id}` })));
  await db.insert(schema.projectMembers).values([
    { projectId: 1, appUserId: 'member', role: 'Project team member' },
    { projectId: 1, appUserId: 'other', role: 'Project team member' },
    { projectId: 1, appUserId: 'lead', role: 'Project responsible' },
    { projectId: 1, appUserId: 'crosslead', role: 'Project team member' },
    { projectId: 2, appUserId: 'crosslead', role: 'Project responsible' }
  ]);
  await db.insert(schema.collaborations).values([1, 2, 3, 4, 5].map(id => ({
    id, companyId: id, projectId: id === 3 ? 3 : id === 4 ? 2 : 1,
    personId: id * 10 + 1, responsible: [1, 3, 5].includes(id) ? 'FR Member' : 'Other Member',
    comment: `Original ${id}`, priority: 'Low', type: 'Financial', amount: 100,
    successful: 0, contacted: 0, letter: 0, meeting: 0, contactInFuture: 0
  })));
});
after(() => {
  client?.close();
  // The runner removes its fixture after this worker exits and Windows releases
  // the native SQLite transaction handles.
  if (!process.env.CDB_TEST_DB_DIR) {
    assert.equal(path.dirname(fixtureDir), os.tmpdir());
    fs.rmSync(fixtureDir, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('editable company IDs require both assignment and current project membership', async () => {
  assert.deepEqual((await rbac.getEditableCompanyIds('member', 'FR Member')).sort(), [1, 5]);
  const res = await permissionRoute.GET(request({}));
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).responsibleCompanyIds.sort(), [1, 5]);
});
test('a member can update an assigned company and its general comment', async () => {
  const res = await companyRoute.PUT(request({ name: 'Updated company', comment: 'Updated general comment' }), params(1));
  assert.equal(res.status, 200);
  assert.equal((await company(1)).name, 'Updated company');
  assert.equal((await company(1)).comment, 'Updated general comment');
});
for (const id of [2, 3, 4]) test(`company ${id} is not editable without an active assignment`, async () => {
  const res = await companyRoute.PUT(request({ name: 'Forbidden' }), params(id));
  assert.equal(res.status, 403);
  assert.equal((await company(id)).name, `Company ${id}`);
});
for (const user of [null, 'locked', 'other']) test(`company edit rejects ${user ?? 'anonymous'} access`, async () => {
  activeUser = user;
  assert.equal((await companyRoute.PUT(request({ name: 'Forbidden' }), params(1))).status, 403);
});
test('assigned company access does not grant company deletion', async () => {
  assert.equal((await companyRoute.DELETE(request({}), params(1))).status, 403);
  assert.ok(await company(1));
});
for (const user of ['admin', 'lead']) test(`${user} retains broad company edit access`, async () => {
  activeUser = user;
  assert.equal((await companyRoute.PUT(request({ comment: 'Managed' }), params(4))).status, 200);
});

test('an assigned member can edit all collaboration business fields and preserve false values', async () => {
  const res = await collaborationRoute.PUT(request(fullEdit({ priority: 'High', amount: 250, type: 'Material', comment: 'Edited' })), params(1));
  assert.equal(res.status, 200);
  const actual = await row(1);
  assert.equal(actual.priority, 'High'); assert.equal(actual.amount, 250);
  assert.equal(actual.type, 'Material'); assert.equal(actual.comment, 'Edited');
  assert.equal(actual.successful, 0); assert.equal(actual.meeting, 0); assert.equal(actual.contactInFuture, 0);
  assert.equal(actual.responsible, 'FR Member'); assert.equal(actual.projectId, 1);
});
for (const changes of [{ responsible: 'Other Member' }, { companyId: 2 }, { projectId: 2 }]) test(`a member cannot reassign or move their row: ${JSON.stringify(changes)}`, async () => {
  assert.equal((await collaborationRoute.PUT(request(fullEdit(changes)), params(1))).status, 403);
  assert.equal((await row(1)).comment, 'Original 1');
});
for (const id of [2, 3, 4]) test(`individual edit is denied for unowned or out-of-project row ${id}`, async () => {
  assert.equal((await collaborationRoute.PUT(request(fullEdit({ comment: 'Forbidden' })), params(id))).status, 403);
  assert.equal((await row(id)).comment, `Original ${id}`);
});
test('a contact from a different company is rejected', async () => {
  assert.equal((await collaborationRoute.PUT(request(fullEdit({ contactId: 21 })), params(1))).status, 400);
  assert.equal((await row(1)).personId, 11);
});
test('invalid collaboration data returns a validation error', async () => {
  assert.equal((await collaborationRoute.PUT(request(fullEdit({ amount: -1 })), params(1))).status, 400);
});
test('individual comment replacement changes only the chosen row', async () => {
  assert.equal((await bulk({ ids: [1], set: { comment: 'Edited single comment' } })).status, 200);
  assert.equal((await row(1)).comment, 'Edited single comment');
  assert.equal((await row(5)).comment, 'Original 5');
  assert.equal((await row(1)).successful, 0);
});
test('bulk comment replacement updates assigned rows only', async () => {
  const res = await bulk({ set: { comment: 'Updated selected comments' } });
  assert.equal(res.status, 200); assert.equal((await res.json()).updatedCount, 2);
  assert.equal((await row(1)).comment, 'Updated selected comments');
  assert.equal((await row(5)).comment, 'Updated selected comments');
  assert.equal((await row(2)).comment, 'Original 2');
});
for (const comment of ['', null]) test(`comments can be cleared with ${JSON.stringify(comment)}`, async () => {
  assert.equal((await bulk({ set: { comment } })).status, 200);
  assert.equal((await row(1)).comment, null); assert.equal((await row(5)).comment, null);
});
test('append keeps the previous text and adds a new line', async () => {
  assert.equal((await bulk({ appendComment: 'Follow-up' })).status, 200);
  assert.equal((await row(1)).comment, 'Original 1\nFollow-up');
});
test('mixing owned and unowned rows fails before any row changes', async () => {
  assert.equal((await bulk({ ids: [1, 2], set: { comment: 'Forbidden' } })).status, 403);
  assert.equal((await row(1)).comment, 'Original 1'); assert.equal((await row(2)).comment, 'Original 2');
});
test('rows in other projects remain untouched and are reported as missing', async () => {
  const res = await bulk({ ids: [1, 4], set: { comment: 'Scoped' } });
  assert.equal(res.status, 200); assert.deepEqual((await res.json()).missingIds, [4]);
  assert.equal((await row(4)).comment, 'Original 4');
});
for (const input of [{ set: { comment: 123 } }, { appendComment: 123 }, { set: { comment: 'Replace' }, appendComment: 'Append' }]) test(`invalid or ambiguous comment input is rejected: ${JSON.stringify(input)}`, async () => {
  assert.equal((await bulk(input)).status, 400); assert.equal((await row(1)).comment, 'Original 1');
});
test('editing comments does not grant bulk reassignment or priority changes', async () => {
  assert.equal((await bulk({ set: { priority: 'High' } })).status, 403);
  assert.equal((await bulk({ set: { responsible: 'Other Member' } })).status, 403);
});
test('an assignment without project membership cannot be used for comment editing', async () => {
  assert.equal((await bulk({ projectId: 3, ids: [3], set: { comment: 'Forbidden' } })).status, 403);
});
for (const user of ['admin', 'lead']) test(`${user} can update comments on all project rows`, async () => {
  activeUser = user;
  assert.equal((await bulk({ ids: [1, 2], set: { comment: 'Managed' } })).status, 200);
  assert.equal((await row(2)).comment, 'Managed');
});
test('members cannot delete collaborations', async () => {
  assert.equal((await collaborationRoute.DELETE(request({}), params(1))).status, 403);
  assert.ok(await row(1));
});
test('UI editing rules follow ownership and the specific project role', () => {
  const { canEditCollaboration } = load('src/lib/edit-permissions.ts');
  const member = { isAdmin: false, isResponsibleOnAnyProject: false, fullName: 'FR Member', editableCompanyIds: [1], responsibleProjectIds: [], teamMemberProjectIds: [1] };
  assert.equal(canEditCollaboration(member, { projectId: 1, responsible: 'FR Member' }), true);
  assert.equal(canEditCollaboration(member, { projectId: 1, responsible: 'Other Member' }), false);
  assert.equal(canEditCollaboration(member, { projectId: 3, responsible: 'FR Member' }), false);
  const otherLead = { ...member, isResponsibleOnAnyProject: true, responsibleProjectIds: [2] };
  assert.equal(canEditCollaboration(otherLead, { projectId: 1, responsible: 'Other Member' }), false);
  assert.equal(canEditCollaboration(otherLead, { projectId: 2, responsible: 'Other Member' }), true);
});

for (const [user, visibleIds] of [
  ['member', [1, 5]], ['other', [2]],
  ['admin', [1, 2, 3, 4, 5]], ['lead', [1, 2, 3, 4, 5]], ['crosslead', [1, 2, 3, 4, 5]]
]) test(`every company visible to ${user} is individually editable`, async () => {
  activeUser = user;
  const res = await companyListRoute.GET(new Request('http://localhost/api/companies'));
  assert.equal(res.status, 200);
  const visible = await res.json();
  assert.deepEqual(visible.map(c => c.id).sort(), visibleIds);
  for (const item of visible) {
    assert.equal((await companyRoute.GET(request({}), params(item.id))).status, 200);
    assert.equal((await companyRoute.PUT(request({ comment: 'Visible and editable' }), params(item.id))).status, 200);
  }
});

test('old assignments without membership are not visible through company detail or history', async () => {
  assert.equal((await companyRoute.GET(request({}), params(3))).status, 403);
  assert.equal((await historyRoute.GET(new Request('http://localhost/api/collaborations?company_id=3'))).status, 403);
});

for (const [user, allowedIds] of [
  ['admin', [1, 6, 7, 8]], ['lead', [1, 6]], ['member', [1]], ['crosslead', [7]]
]) test(`company-history edit buttons and API agree for ${user}`, async () => {
  activeUser = user;
  await db.insert(schema.collaborations).values([
    { id: 6, companyId: 1, projectId: 1, responsible: 'Other Member' },
    { id: 7, companyId: 1, projectId: 2, responsible: 'FR Member' },
    { id: 8, companyId: 1, projectId: 3, responsible: 'Other Member' }
  ].map(item => ({ ...item, personId: 11, comment: `History ${item.id}`, priority: 'Low', type: 'Financial', amount: 100, successful: 0, contacted: 0, letter: 0, meeting: 0, contactInFuture: 0 })));
  const res = await historyRoute.GET(new Request('http://localhost/api/collaborations?company_id=1'));
  assert.equal(res.status, 200);
  const history = await res.json();
  assert.deepEqual(history.map(c => c.id).sort((a,b) => a-b), [1, 6, 7, 8]);
  const permissions = await (await permissionRoute.GET(request({}))).json();
  const { canEditCollaboration } = load('src/lib/edit-permissions.ts');
  for (const item of history) {
    const allowed = allowedIds.includes(item.id);
    assert.equal(canEditCollaboration(permissions, item), allowed);
    const edit = fullEdit({ companyId: item.companyId, projectId: item.projectId, contactId: item.contactId, responsible: item.responsible, comment: 'History edited' });
    assert.equal((await collaborationRoute.PUT(request(edit), params(item.id))).status, allowed ? 200 : 403);
  }
});

for (const [user, editableIds] of [
  ['admin', [1, 2, 5]], ['lead', [1, 2, 5]], ['member', [1, 5]], ['crosslead', []]
]) test(`project-table edit buttons follow this project's role for ${user}`, async () => {
  activeUser = user;
  const res = await historyRoute.GET(new Request('http://localhost/api/collaborations?project_id=1'));
  assert.equal(res.status, 200);
  const rows = await res.json();
  const permissions = await (await permissionRoute.GET(request({}))).json();
  const { canEditCollaboration } = load('src/lib/edit-permissions.ts');
  assert.deepEqual(rows.filter(row => canEditCollaboration(permissions, row)).map(row => row.id).sort(), editableIds);
});
