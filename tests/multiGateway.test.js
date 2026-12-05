import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import Attempt from '../server/models/GatewayPaymentAttempt.js';
import {verifyRazorpayCheckoutSignature,verifyRazorpayWebhook} from '../server/services/razorpayStudentGateway.js';
import {verifyCashfreeWebhook,createCashfreeOrder} from '../server/services/cashfreeService.js';
import {gatewayPublicStatus} from '../server/services/gatewayCredentials.js';

test('Razorpay checkout signatures reject altered payment data',()=>{
  const keySecret='merchant_secret',orderId='order_123',paymentId='pay_123';
  const signature=crypto.createHmac('sha256',keySecret).update(`${orderId}|${paymentId}`).digest('hex');
  assert.equal(verifyRazorpayCheckoutSignature({orderId,paymentId,signature,keySecret}),true);
  assert.equal(verifyRazorpayCheckoutSignature({orderId,paymentId:'pay_changed',signature,keySecret}),false);
});

test('Razorpay webhook verification uses the untouched raw body',()=>{
  const raw=Buffer.from('{"event":"payment.captured"}'),secret='webhook_secret';
  const signature=crypto.createHmac('sha256',secret).update(raw).digest('hex');
  assert.equal(verifyRazorpayWebhook({rawBody:raw,signature,webhookSecret:secret}),true);
  assert.equal(verifyRazorpayWebhook({rawBody:Buffer.from(`${raw} `),signature,webhookSecret:secret}),false);
});

test('Cashfree webhook signature includes timestamp and raw body',()=>{
  const raw=Buffer.from('{"type":"PAYMENT_SUCCESS_WEBHOOK"}'),timestamp='1700000000000',clientSecret='cashfree_secret';
  const signature=crypto.createHmac('sha256',clientSecret).update(`${timestamp}${raw}`).digest('base64');
  assert.equal(verifyCashfreeWebhook({rawBody:raw,signature,timestamp,clientSecret}),true);
  assert.equal(verifyCashfreeWebhook({rawBody:raw,signature,timestamp:'1700000000001',clientSecret}),false);
});

test('Cashfree order creation uses server amount and idempotency key',async()=>{
  const previous=global.fetch;let request;
  global.fetch=async(url,options)=>{request={url,options};return{ok:true,status:200,json:async()=>({cf_order_id:44,order_id:'CP_ORDER_1',order_status:'ACTIVE',payment_session_id:'session_1',order_amount:500,order_currency:'INR'})}};
  try{const result=await createCashfreeOrder({clientId:'id',clientSecret:'secret',environment:'sandbox',orderId:'CP_ORDER_1',amount:500,customer:{id:'STU-1',name:'Student',phone:'9999999999'},returnUrl:'https://example.test/return',notifyUrl:'https://example.test/webhook'});assert.equal(result.sessionId,'session_1');assert.equal(request.options.headers['x-idempotency-key'],'CP_ORDER_1');assert.equal(JSON.parse(request.options.body).order_amount,500)}finally{global.fetch=previous}
});

test('safe gateway status never contains merchant secrets',()=>{
  const publicData=gatewayPublicStatus({defaultStudentGateway:'razorpay',razorpayEnvironment:'test',razorpayTestKeyId:'rzp_test_abc',razorpayTestKeySecretEncrypted:'ciphertext',razorpayConnectionStatus:'connected',razorpayEnabled:true,cashfreeEnvironment:'sandbox',cashfreeSandboxClientIdEncrypted:'ciphertext',cashfreeSandboxClientSecretEncrypted:'ciphertext',cashfreeConnectionStatus:'pending'});
  assert.equal(publicData.razorpay.hasCredentials,true);assert.equal(publicData.cashfree.hasCredentials,true);assert.equal(JSON.stringify(publicData).includes('ciphertext'),false);assert.equal('keySecret' in publicData.razorpay,false);
});

test('gateway attempt indexes prevent duplicate provider payments and receipts',()=>{
  const indexes=Attempt.schema.indexes().map(([keys,options])=>({keys,options}));
  assert.ok(indexes.some(item=>item.keys.providerPaymentId===1&&item.options.unique&&item.options.sparse));
  assert.ok(indexes.some(item=>item.keys.studentPaymentId===1&&item.options.unique&&item.options.sparse));
  assert.ok(indexes.some(item=>item.keys.ownerId===1&&item.keys.clientRequestId===1&&item.options.unique));
});

test('attempt states distinguish pending failed verified and review outcomes',()=>{
  const values=Attempt.schema.path('status').enumValues;
  ['pending','failed','verified','reconciliation_required','refunded','disputed'].forEach(value=>assert.ok(values.includes(value)));
});

test('student fee webhooks are raw and separate from subscription webhook',()=>{
  const source=fs.readFileSync(new URL('../server/app.js',import.meta.url),'utf8');
  const subscription=source.indexOf('/api/subscriptions/webhook'),student=source.indexOf('/api/student-payment-webhooks'),jsonMiddleware=source.indexOf('app.use(express.json');
  assert.ok(subscription>=0&&student>=0&&subscription!==student);assert.ok(source.includes('express.raw({ type: "application/json"'));assert.ok(student<jsonMiddleware);
});

test('webhooks deduplicate events and do not regress verified attempts',()=>{
  const source=fs.readFileSync(new URL('../server/routes/studentGatewayWebhookRoutes.js',import.meta.url),'utf8');
  assert.match(source,/processedEventIds\.includes\(eventId\)/);assert.match(source,/attempt\.status!==['"]verified['"]/);assert.match(source,/fetchRazorpayPayment/);assert.match(source,/fetchCashfreeOrder/);
});

test('subscription and institute merchant credentials use separate services',()=>{
  const subscription=fs.readFileSync(new URL('../server/routes/subscriptionRoutes.js',import.meta.url),'utf8'),student=fs.readFileSync(new URL('../server/routes/studentGatewayRoutes.js',import.meta.url),'utf8');
  assert.match(subscription,/razorpayWebhook/);assert.match(student,/razorpayCredentials\(context\.settings/);assert.doesNotMatch(student,/config\/razorpay/);
});
