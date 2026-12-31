import crypto from "node:crypto";
import Razorpay from "razorpay";

const safeEqual = (a, b) => {
  const left = Buffer.from(String(a || ""), "utf8"),
    right = Buffer.from(String(b || ""), "utf8");
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};
export const razorpayClient = ({ keyId, keySecret }) => new Razorpay({ key_id: keyId, key_secret: keySecret });
export async function testRazorpayConnection(credentials) {
  try {
    const client = razorpayClient(credentials),
      orders = await client.orders.all({ count: 1 });
    return { verified: Array.isArray(orders?.items), message: "Razorpay credentials verified" };
  } catch {
    return { verified: false, message: "Razorpay rejected the credentials" };
  }
}
export async function createRazorpayOrder({ credentials, amountPaise, receipt, notes }) {
  const order = await razorpayClient(credentials).orders.create({ amount: amountPaise, currency: "INR", receipt, notes });
  return { providerOrderId: order.id, status: order.status, amount: order.amount, currency: order.currency };
}
export async function fetchRazorpayPayment({ credentials, paymentId }) {
  return razorpayClient(credentials).payments.fetch(paymentId);
}
export function verifyRazorpayCheckoutSignature({ orderId, paymentId, signature, keySecret }) {
  return safeEqual(crypto.createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex"), signature);
}
export function verifyRazorpayWebhook({ rawBody, signature, webhookSecret }) {
  return safeEqual(crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex"), signature);
}

export async function fetchRazorpayOrderPayments({ credentials, orderId }) {
  const response = await razorpayClient(credentials).orders.fetchPayments(orderId);

  return response.items || [];
}
