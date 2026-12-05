import crypto from "node:crypto";
const BASE_URLS = {
  sandbox: "https://sandbox.cashfree.com/pg",
  production: "https://api.cashfree.com/pg",
};

export async function verifyCashfreeCredentials({environment}){if(!['sandbox','production'].includes(environment))throw new Error('Invalid Cashfree environment');return{verified:false,pending:true,message:'Credentials were saved securely. Cashfree API verification remains pending because ClassesPro will not create a chargeable order merely to test credentials.'}}

export async function createCashfreeOrder({clientId,clientSecret,environment,orderId,amount,customer,returnUrl,notifyUrl}){
  const response=await fetch(`${BASE_URLS[environment]}/orders`,{method:'POST',headers:{'Content-Type':'application/json','x-client-id':clientId,'x-client-secret':clientSecret,'x-api-version':'2023-08-01','x-idempotency-key':orderId},body:JSON.stringify({order_id:orderId,order_amount:amount,order_currency:'INR',customer_details:{customer_id:String(customer.id),customer_name:customer.name,customer_email:customer.email||undefined,customer_phone:customer.phone},order_meta:{return_url:returnUrl,notify_url:notifyUrl},order_note:'ClassesPro student fee payment'}),signal:AbortSignal.timeout(15000)});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message||'Cashfree order creation failed');return{providerOrderId:data.order_id,status:data.order_status,sessionId:data.payment_session_id,amount:data.order_amount,currency:data.order_currency};
}
export async function fetchCashfreeOrder({clientId,clientSecret,environment,orderId}){const response=await fetch(`${BASE_URLS[environment]}/orders/${encodeURIComponent(orderId)}`,{headers:{'x-client-id':clientId,'x-client-secret':clientSecret,'x-api-version':'2023-08-01'},signal:AbortSignal.timeout(12000)}),data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message||'Cashfree order lookup failed');return data}
export function verifyCashfreeWebhook({rawBody,signature,timestamp,clientSecret}){if(!signature||!timestamp)return false;const expected=crypto.createHmac('sha256',clientSecret).update(`${timestamp}${rawBody.toString('utf8')}`).digest('base64'),left=Buffer.from(expected),right=Buffer.from(String(signature));return left.length===right.length&&crypto.timingSafeEqual(left,right)}
