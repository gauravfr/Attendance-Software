import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html=fs.readFileSync(new URL('../client/student/portal.html',import.meta.url),'utf8');
const js=fs.readFileSync(new URL('../client/assets/js/student-portal.js',import.meta.url),'utf8');
const css=fs.readFileSync(new URL('../client/assets/css/student-portal.css',import.meta.url),'utf8');

test('mobile bottom navigation exposes four synchronized primary routes',()=>{
  assert.match(html,/student-bottom-nav/);
  for(const route of ['#dashboard','#attendance','#fees','#profile'])assert.match(html,new RegExp(`href="${route}"`));
  assert.match(js,/querySelectorAll\('\[data-student-navigation\] a'\)/);
  assert.match(js,/aria-current/);
});

test('drawer supports backdrop escape focus trap and scroll locking',()=>{
  for(const feature of ['studentBackdrop','studentDrawerClose','Escape','drawer-open','aria-expanded','aria-hidden','lastFocus'])assert.ok(js.includes(feature)||html.includes(feature)||css.includes(feature),feature);
  assert.match(js,/event\.key!=='Tab'/);
  assert.match(js,/lastFocus\?\.focus/);
});

test('attendance uses backend values in a compact hero and status grid',()=>{
  assert.match(js,/data\.summary/);
  assert.match(js,/attendance-ring/);
  assert.match(js,/attendance-status-grid/);
  for(const status of ['Present','Absent','Late','Leave'])assert.ok(js.includes(status));
  assert.doesNotMatch(js,/attendancePercentage\s*=.*present/);
});

test('all portal modules retain their existing API routes',()=>{
  for(const endpoint of ['/student-portal/dashboard','/student-portal/attendance','/student-portal/fees','/student-portal/payment-options','/student-portal/payments','/student-portal/receipts','/student-portal/profile','/student-auth/password/change'])assert.ok(js.includes(endpoint),endpoint);
});

test('payment readiness does not introduce a fake direct payment action',()=>{
  assert.match(js,/No direct Pay Now action is available/);
  assert.doesNotMatch(js,/data-pay-now|id="payNow"/);
});

test('mobile safe areas compact grids and reduced motion are present',()=>{
  assert.match(css,/env\(safe-area-inset-bottom\)/);
  assert.match(css,/@media\(max-width:320px\)/);
  assert.match(css,/@media\(max-width:360px\)/);
  assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/prefers-reduced-motion/);
  assert.match(css,/overflow-x:hidden/);
});

test('account security keeps password inputs private with accessible toggles',()=>{
  assert.match(js,/type="password"/);
  assert.match(js,/data-password-toggle/);
  assert.match(js,/autocomplete="current-password"/);
  assert.match(js,/autocomplete="new-password"/);
  assert.doesNotMatch(js,/value=.*password/i);
});
