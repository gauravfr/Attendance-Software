import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import StudentAuth from '../server/models/StudentAuth.js';
import Settings from '../server/models/InstituteSettings.js';

const auth=fs.readFileSync(new URL('../server/routes/studentAuthRoutes.js',import.meta.url),'utf8');
const middleware=fs.readFileSync(new URL('../server/middleware/studentAuth.js',import.meta.url),'utf8');
const access=fs.readFileSync(new URL('../server/routes/studentAccessRoutes.js',import.meta.url),'utf8');
const portal=fs.readFileSync(new URL('../server/routes/studentPortalRoutes.js',import.meta.url),'utf8');
const ownerAuth=fs.readFileSync(new URL('../server/middleware/auth.js',import.meta.url),'utf8');

test('student authentication data is separate and tenant scoped',()=>{
  assert.ok(StudentAuth.schema.path('ownerId'));
  assert.ok(StudentAuth.schema.path('studentId'));
  assert.equal(StudentAuth.schema.path('passwordHash').options.select,false);
  const index=StudentAuth.schema.indexes().find(([keys])=>keys.ownerId===1&&keys.studentId===1);
  assert.equal(index?.[1].unique,true);
});

test('institute portal codes are authoritative, unique and sparse',()=>{
  const index=Settings.schema.indexes().find(([keys])=>keys.studentPortalCode===1);
  assert.equal(index?.[1].unique,true);assert.equal(index?.[1].sparse,true);
  assert.match(auth,/Settings\.findOne\(\{studentPortalCode:instituteCode\}\)/);
});

test('student passwords and setup tokens are never stored as plaintext',()=>{
  assert.match(auth,/bcrypt\.hash\(password,12\)/);
  assert.match(access,/setupTokenHash:hashToken\(token\)/);
  assert.doesNotMatch(access,/passwordHash:\s*(token|req\.body)/);
  assert.match(auth,/setupTokenExpiresAt:\{\$gt:new Date\(\)\}/);
});

test('student sessions use a separate role-bound cookie and version',()=>{
  assert.match(auth,/student_token/);assert.match(auth,/kind:'student'/);assert.match(auth,/audience:'classespro-student'/);
  assert.match(middleware,/payload\.kind!=='student'/);assert.match(middleware,/sessionVersion:payload\.sv/);
  assert.doesNotMatch(ownerAuth,/student_token/);
});

test('student state changes require double-submit CSRF protection',()=>{
  assert.match(middleware,/student_csrf/);assert.match(middleware,/x-csrf-token/);assert.match(middleware,/timingSafeEqual/);
  assert.match(auth,/authenticateStudent,requireStudentCsrf/);
});

test('login is generic, throttled and account locked after failures',()=>{
  assert.match(auth,/studentLoginLimiter/);assert.match(auth,/Invalid institute code, Student ID, or password/);
  assert.match(auth,/failedLoginCount>=5/);assert.match(auth,/lockedUntil=new Date/);
});

test('portal APIs derive owner and student scope only from the authenticated session',()=>{
  assert.match(portal,/router\.use\(authenticateStudent\)/);
  assert.match(portal,/const scope=req=>\(\{ownerId:req\.student\.ownerId,studentId:req\.student\.id\}\)/);
  assert.doesNotMatch(portal,/req\.body\.studentId|req\.query\.studentId/);
});

test('student portal is read-only for attendance and financial records',()=>{
  assert.doesNotMatch(portal,/AttendanceRecord\.(create|update|delete)/);
  assert.doesNotMatch(portal,/Payment\.(create|update|delete)/);
  assert.match(portal,/Payment\.find\(scope\(req\)\)/);
  assert.match(portal,/AttendanceRecord\.find\(scope\(req\)\)/);
});

test('receipt lookup prevents insecure direct object access',()=>{
  assert.match(portal,/Payment\.findOne\(\{_id:req\.params\.id,\.\.\.scope\(req\)\}\)/);
});

test('removed students keep portal identity but show no active class',()=>{
  assert.match(portal,/classEnrollmentActive===false\?null/);
  assert.doesNotMatch(access,/StudentAuth\.(delete|remove)/);
});
