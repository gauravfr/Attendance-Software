import { Router } from "express";
import crypto from "node:crypto";
import mongoose from "mongoose";
import Student from "../models/Student.js";
import Payment from "../models/StudentPayment.js";
import FeeRequest from "../models/StudentFeeRequest.js";
import Attempt from "../models/GatewayPaymentAttempt.js";
import { hashToken } from "../utils/security.js";
import { ok, fail } from "../utils/apiResponse.js";
import { authenticate, requireActiveSubscription } from "../middleware/auth.js";
import { loadGatewaySettings, gatewayPublicStatus, razorpayCredentials, cashfreeCredentials } from "../services/gatewayCredentials.js";
import { createRazorpayOrder, fetchRazorpayPayment, fetchRazorpayOrderPayments, verifyRazorpayCheckoutSignature } from "../services/razorpayStudentGateway.js";
import { createCashfreeOrder, fetchCashfreeOrder } from "../services/cashfreeService.js";
import { finalizeGatewayPayment } from "../services/gatewayPaymentFinalizer.js";

const router = Router(),
  paidTotal = async (studentId, ownerId) => {
    const [row] = await Payment.aggregate([
      { $match: { ownerId: new mongoose.Types.ObjectId(ownerId), studentId: new mongoose.Types.ObjectId(studentId) } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]);
    return row?.total || 0;
  };
async function publicContext(token) {
  const request = await FeeRequest.findOne({ publicTokenHash: hashToken(token) })
    .select("+publicTokenHash")
    .populate("studentId");
  if (!request || request.expiresAt < new Date() || ["cancelled", "expired"].includes(request.status)) return null;
  const settings = await loadGatewaySettings(request.ownerId),
    paid = await paidTotal(request.studentId._id, request.ownerId);
  return { request, student: request.studentId, settings, remaining: Math.max(0, request.studentId.finalFees - paid) };
}
const publicAttempt = (attempt) => ({
  id: attempt.id,
  provider: attempt.provider,
  internalOrderId: attempt.internalOrderId,
  providerOrderId: attempt.providerOrderId,
  amount: attempt.amount,
  currency: attempt.currency,
  status: attempt.status,
  providerStatus: attempt.providerStatus,
  studentPaymentId: attempt.studentPaymentId,
});
router.get("/public/:token/options", async (req, res) => {
  const context = await publicContext(req.params.token);
  if (!context) return fail(res, "Payment session is invalid or expired.", [], 404);
  const gateways = gatewayPublicStatus(context.settings),
    available = [];
  if (gateways.razorpay.enabled && gateways.razorpay.status === "connected") available.push({ id: "razorpay", label: "Razorpay", recommended: true, environment: gateways.razorpay.environment });
  if (gateways.cashfree.enabled && gateways.cashfree.status === "connected") available.push({ id: "cashfree", label: "Cashfree", environment: gateways.cashfree.environment });
  if (gateways.upi.enabled) available.push({ id: "upi", label: "Direct UPI", manual: true });
  ok(res, "Payment options loaded", {
    student: { name: context.student.name, studentId: context.student.studentId },
    request: { amount: context.request.requestedAmount, currency: "INR" },
    remaining: context.remaining,
    defaultGateway: gateways.defaultGateway,
    available,
  });
});
router.post("/public/:token/orders", async (req, res, next) => {
  try {
    const context = await publicContext(req.params.token);
    if (!context) return fail(res, "Payment session is invalid or expired.", [], 404);
    const provider = req.body?.provider,
      amount = Number(req.body?.amount),
      clientRequestId = String(req.body?.clientRequestId || "").trim();
    if (!["razorpay", "cashfree"].includes(provider)) return fail(res, "Select a configured online gateway.", [], 422);
    if (!clientRequestId || clientRequestId.length > 128) return fail(res, "A valid checkout request ID is required.", [], 422);
    if (!Number.isFinite(amount) || amount <= 0 || amount > context.remaining || amount > context.request.requestedAmount)
      return fail(res, "Payment amount exceeds the allowed outstanding amount.", [], 422);
    const existing = await Attempt.findOne({ ownerId: context.request.ownerId, clientRequestId });
    if (existing)
      return ok(res, "Existing checkout attempt returned", {
        attempt: publicAttempt(existing),
        checkout:
          existing.provider === "razorpay"
            ? {
                keyId: context.settings.razorpayEnvironment === "live" ? context.settings.razorpayLiveKeyId : context.settings.razorpayTestKeyId,
                orderId: existing.providerOrderId,
                amount: Math.round(existing.amount * 100),
                currency: "INR",
              }
            : { paymentSessionId: existing.checkoutSessionId, environment: existing.environment },
      });
    const status = gatewayPublicStatus(context.settings)[provider];
    if (!status.enabled || status.status !== "connected") return fail(res, "This gateway is not configured and verified.", [], 422);
    const internalOrderId = `CP_${crypto.randomUUID().replaceAll("-", "").slice(0, 24)}`,
      baseUrl = `${req.protocol}://${req.get("host")}`;
    let created, environment;
    if (provider === "razorpay") {
      environment = context.settings.razorpayEnvironment;
      const credentials = razorpayCredentials(context.settings, environment);
      created = await createRazorpayOrder({ credentials, amountPaise: Math.round(amount * 100), receipt: internalOrderId, notes: { attempt: internalOrderId, student: String(context.student._id) } });
    } else {
      environment = context.settings.cashfreeEnvironment;
      const credentials = cashfreeCredentials(context.settings, environment);
      created = await createCashfreeOrder({
        ...credentials,
        environment,
        orderId: internalOrderId,
        amount,
        customer: { id: context.student.studentId, name: context.student.name, email: context.student.email, phone: context.student.mobile },
        returnUrl: `${baseUrl}/payment-request.html?gateway_return=1&order_id={order_id}`,
        notifyUrl: `${baseUrl}/api/student-payment-webhooks/cashfree`,
      });
    }
    const attempt = await Attempt.create({
      ownerId: context.request.ownerId,
      studentId: context.student._id,
      feeRequestId: context.request._id,
      provider,
      environment,
      internalOrderId,
      providerOrderId: created.providerOrderId,
      checkoutSessionId: created.sessionId,
      amount,
      currency: "INR",
      status: "pending",
      providerStatus: created.status,
      clientRequestId,
      transitions: [{ status: "pending", source: "order_api" }],
    });
    ok(
      res,
      "Gateway order created",
      {
        attempt: publicAttempt(attempt),
        checkout:
          provider === "razorpay"
            ? {
                keyId: environment === "live" ? context.settings.razorpayLiveKeyId : context.settings.razorpayTestKeyId,
                orderId: created.providerOrderId,
                amount: Math.round(amount * 100),
                currency: "INR",
                name: context.settings.instituteName,
                description: context.request.purpose,
                prefill: { name: context.student.guardianName, email: context.student.email, contact: context.student.mobile },
              }
            : { paymentSessionId: created.sessionId, environment },
      },
      201,
    );
  } catch (error) {
    next(error);
  }
});
router.post("/public/:token/razorpay/confirm", async (req, res) => {
  const context = await publicContext(req.params.token);
  if (!context) return fail(res, "Payment session is invalid or expired.", [], 404);
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {},
    attempt = await Attempt.findOne({ ownerId: context.request.ownerId, provider: "razorpay", providerOrderId: orderId, feeRequestId: context.request._id });
  if (!attempt) return fail(res, "Unknown Razorpay order.", [], 404);
  const credentials = razorpayCredentials(context.settings, attempt.environment);
  if (!verifyRazorpayCheckoutSignature({ orderId, paymentId, signature, keySecret: credentials.keySecret })) return fail(res, "Razorpay signature verification failed.", [], 401);
  const payment = await fetchRazorpayPayment({ credentials, paymentId });
  if (
    payment.order_id !== attempt.providerOrderId ||
    payment.currency !== "INR" ||
    Number(payment.amount) !== Math.round(attempt.amount * 100) ||
    payment.status !== "captured" ||
    Number(payment.amount_refunded || 0) !== 0 ||
    Number(payment.amount_refunded || 0) !== 0
  )
    return fail(res, "Razorpay has not confirmed a captured payment.", [], 409);
  const result = await finalizeGatewayPayment({
    attemptId: attempt._id,
    providerPaymentId: payment.id,
    providerStatus: payment.status,
    paymentMethod: payment.method,
    paymentMethod: payment.method,
    source: "checkout_confirmation",
  });
  ok(res, result.reconciliationRequired ? "Payment requires reconciliation." : "Payment verified and recorded", { attempt: publicAttempt(result.attempt), receiptId: result.payment?._id || null });
});
router.get("/public/:token/attempts/:id", async (req, res) => {
  const context = await publicContext(req.params.token);
  if (!context) return fail(res, "Payment session is invalid or expired.", [], 404);
  const attempt = await Attempt.findOne({ _id: req.params.id, ownerId: context.request.ownerId, feeRequestId: context.request._id });
  return attempt ? ok(res, "Payment status loaded", { attempt: publicAttempt(attempt) }) : fail(res, "Payment attempt not found.", [], 404);
});

router.post("/attempts/:id/reconcile", authenticate, requireActiveSubscription, async (req, res) => {
  try {
    const attempt = await Attempt.findOne({
      _id: req.params.id,
      ownerId: req.user.id,
    });

    if (!attempt) {
      return fail(res, "Payment attempt not found.", [], 404);
    }

    if (attempt.status === "verified") {
      return ok(res, "Payment already verified.", {
        attempt: publicAttempt(attempt),
      });
    }

    if (["refunded", "disputed"].includes(attempt.status)) {
      return fail(res, "Payment requires manual review.", [], 409);
    }

    const settings = await loadGatewaySettings(req.user.id);

    // Razorpay reconciliation
    if (attempt.provider === "razorpay") {
      const credentials = razorpayCredentials(settings, attempt.environment);

      const payments = await fetchRazorpayOrderPayments({
        credentials,
        orderId: attempt.providerOrderId,
      });

      const captured = payments.filter((item) => item.status === "captured");

      if (!captured.length) {
        return ok(res, "Payment is not captured yet.", {
          attempt: publicAttempt(attempt),
        });
      }

      const payment = captured[0];

      if (
        captured.length !== 1 ||
        payment.order_id !== attempt.providerOrderId ||
        payment.currency !== "INR" ||
        Number(payment.amount) !== Math.round(attempt.amount * 100) ||
        Number(payment.amount_refunded || 0) !== 0
      ) {
        return fail(res, "Payment requires manual review.", [], 409);
      }

      const result = await finalizeGatewayPayment({
        attemptId: attempt._id,
        providerPaymentId: payment.id,
        providerStatus: payment.status,
        paymentMethod: payment.method,
        source: "reconciliation",
      });

      return ok(res, result.reconciliationRequired ? "Payment requires reconciliation." : "Razorpay payment verified successfully.", { attempt: publicAttempt(result.attempt) });
    }

    // Cashfree reconciliation
    const credentials = cashfreeCredentials(settings, attempt.environment);

    const order = await fetchCashfreeOrder({
      ...credentials,
      environment: attempt.environment,
      orderId: attempt.providerOrderId,
    });

    if (order.order_status !== "PAID") {
      return ok(res, "Cashfree order is not paid.", {
        attempt: publicAttempt(attempt),
      });
    }

    const result = await finalizeGatewayPayment({
      attemptId: attempt._id,
      providerPaymentId: String(order.cf_order_id || attempt.providerOrderId),
      providerStatus: order.order_status,
      source: "reconciliation",
    });

    return ok(res, "Cashfree reconciliation complete.", {
      attempt: publicAttempt(result.attempt),
    });
  } catch (error) {
    return fail(res, "Unable to reconcile payment. Please retry later.", [], 502);
  }
});

export default router;
