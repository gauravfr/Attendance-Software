import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const dashboard=fs.readFileSync(new URL('../client/assets/js/dashboard.js',import.meta.url),'utf8');
const workspace=fs.readFileSync(new URL('../client/assets/js/billing-workspaces.js',import.meta.url),'utf8');
const component=fs.readFileSync(new URL('../client/assets/js/student-portal-access.js',import.meta.url),'utf8');
const routes=fs.readFileSync(new URL('../server/routes/studentAccessRoutes.js',import.meta.url),'utf8');

test('main and class workspace student details mount the shared portal access card',()=>{
  assert.match(dashboard,/renderStudentPortalAccessCard\(\$\('#mainStudentPortalAccess'\),s\)/);
  assert.match(workspace,/renderStudentPortalAccessCard\(document\.querySelector\('#workspaceStudentPortalAccess'\),student\)/);
});

test('shared card exposes actual identity, status and all owner actions',()=>{
  for(const value of ['data.instituteCode','student.studentId','access.status','Enable Portal Access','Generate / Regenerate Setup Link','Copy Setup Link','Revoke All Sessions','Disable Portal Access'])assert.ok(component.includes(value),value);
  assert.match(component,/get\(`\/student-access\/\$\{student\._id\}`\)/);
  assert.match(component,/post\(`\/student-access\/\$\{student\._id\}\/enable`/);
  assert.match(component,/post\(`\/student-access\/\$\{student\._id\}\/revoke`/);
  assert.match(component,/del\(`\/student-access\/\$\{student\._id\}`\)/);
});

test('plaintext setup links only enter the DOM after successful generation',()=>{
  assert.doesNotMatch(routes,/setupUrl.*router\.get/s);
  assert.match(component,/result\.setupUrl/);
  assert.match(component,/shown only now/);
});

test('backend status reports setup expiry without returning token hashes',()=>{
  assert.match(routes,/setupLinkExpired/);
  assert.match(routes,/select\('\+setupTokenExpiresAt'\)/);
  assert.doesNotMatch(routes,/safe=.*setupTokenHash/);
});

test('portal card handles loading errors retries and duplicate clicks',()=>{
  assert.match(component,/Loading Student Portal Access/);
  assert.match(component,/data-portal-retry/);
  assert.ok((component.match(/busy\(button,true/g)||[]).length>=3);
});
