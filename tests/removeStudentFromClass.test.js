import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Student from '../server/models/Student.js';

const advanced=fs.readFileSync(new URL('../server/routes/advancedBillingRoutes.js',import.meta.url),'utf8');
const attendance=fs.readFileSync(new URL('../server/routes/attendanceRoutes.js',import.meta.url),'utf8');
const billing=fs.readFileSync(new URL('../server/routes/billingRoutes.js',import.meta.url),'utf8');
const frontend=fs.readFileSync(new URL('../client/assets/js/billing-workspaces.js',import.meta.url),'utf8');

test('student assignment supports inactive archival without deleting the class link',()=>{
  assert.equal(Student.schema.path('classEnrollmentActive').options.default,true);
  assert.ok(Student.schema.path('classRemovedAt'));
  assert.ok(Student.schema.path('classRemovedBy'));
});

test('remove-from-class endpoint is tenant scoped, validated and concurrency safe',()=>{
  assert.match(advanced,/router\.delete\('\/classes\/:classId\/students\/:studentId'/);
  assert.match(advanced,/!validId\(classId\)\|\|!validId\(studentId\)/);
  assert.match(advanced,/ClassModel\.findOne\(\{_id:classId,\.\.\.owner\(req\)\}\)/);
  assert.match(advanced,/Student\.findOne\(\{_id:studentId,\.\.\.owner\(req\)\}\)/);
  assert.match(advanced,/classEnrollmentActive:\{\$ne:false\}/);
  assert.match(advanced,/Student was already removed from this class/);
  assert.doesNotMatch(advanced,/deleteOne|deleteMany/);
});

test('financial history stays attributed while only active roster is returned',()=>{
  assert.match(advanced,/allStudents=await Student\.find/);
  assert.match(advanced,/financials=paymentTotals\(allStudents,payments\)/);
  assert.match(advanced,/activeStudents\.length/);
  for(const model of ['Payment','AttendanceSession','AttendanceRecord','GatewayPaymentAttempt'])assert.doesNotMatch(advanced,new RegExp(`${model}\\.(delete|remove)`));
});

test('future attendance queries exclude inactive class assignments',()=>{
  assert.ok((attendance.match(/classEnrollmentActive:\{\$ne:false\}/g)||[]).length>=6);
  assert.doesNotMatch(attendance,/AttendanceRecord\.(delete|remove)/);
});

test('editing a class assignment re-enrolls the preserved student profile',()=>{
  assert.match(billing,/student\.classEnrollmentActive=true/);
  assert.match(billing,/student\.classRemovedAt=undefined/);
  assert.match(billing,/student\.classRemovedBy=undefined/);
});

test('students tab exposes an accessible menu and confirmed server-backed removal',()=>{
  for(const text of ['aria-haspopup="menu"','Remove from Class','Remove Student from Class?','will remain preserved','Removing'])assert.match(frontend,new RegExp(text.replace(/[?]/g,'\\?')));
  assert.match(frontend,/await del\(`\/billing\/classes\/\$\{encodeURIComponent\(item\._id\)\}\/students\/\$\{encodeURIComponent\(student\._id\)\}`\)/);
  assert.match(frontend,/await classWorkspace\(item\._id,'students'\)/);
});
