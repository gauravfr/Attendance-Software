import crypto from "node:crypto";
import Attempt from "../models/GatewayPaymentAttempt.js";
import Payment from "../models/StudentPayment.js";

import { loadGatewaySettings, razorpayCredentials } from "./gatewayCredentials.js";

import { createRazorpayOrder, fetchRazorpayPayment, verifyRazorpayCheckoutSignature } from "./razorpayStudentGateway.js";

import { finalizeGatewayPayment } from "./gatewayPaymentFinalizer.js";

function checkoutError(message, status = 422) {
  return Object.assign(new Error(message), { status });
}

export async function createStudentRazorpayCheckout({ student, amount, clientRequestId }) {
  const ownerId = student.ownerId;
  const studentId = student._id;

  const amountPaise = Math.round(Number(amount) * 100);

  if (!Number.isSafeInteger(amountPaise) || amountPaise < 100 || Math.abs(Number(amount) * 100 - amountPaise) > 0.000001) {
    throw checkoutError("Enter a valid payment amount.");
  }

  if (typeof clientRequestId !== "string" || !/^[a-zA-Z0-9-]{16,100}$/.test(clientRequestId)) {
    throw checkoutError("Invalid payment request.");
  }

  const settings = await loadGatewaySettings(ownerId);

  if (!settings?.razorpayEnabled || settings.razorpayConnectionStatus !== "connected") {
    throw checkoutError("Razorpay is not available.", 409);
  }

  const environment = settings.razorpayEnvironment;
  const credentials = razorpayCredentials(settings, environment);

  const requestId = `student:${studentId}:${clientRequestId}`;

  const existing = await Attempt.findOne({
    ownerId,
    studentId,
    clientRequestId: requestId,
  });

  if (existing) {
    if (Math.round(existing.amount * 100) !== amountPaise || existing.environment !== environment || existing.status !== "pending") {
      throw checkoutError("This payment request cannot be reused.", 409);
    }

    return {
      attemptId: existing.id,
      orderId: existing.providerOrderId,
      amount: amountPaise,
      currency: "INR",
      keyId: credentials.keyId,
    };
  }

  const payments = await Payment.find({
    ownerId,
    studentId,
  })
    .select("amount")
    .lean();

  const paidPaise = payments.reduce((total, payment) => total + Math.round(payment.amount * 100), 0);

  const remainingPaise = Math.max(0, Math.round(student.finalFees * 100) - paidPaise);

  if (amountPaise > remainingPaise) {
    throw checkoutError("Payment amount exceeds outstanding fees.");
  }

  const pending = await Attempt.exists({
    ownerId,
    studentId,
    status: {
      $in: ["created", "pending", "reconciliation_required"],
    },
  });

  if (pending) {
    throw checkoutError("An earlier payment is pending. Contact your institute before retrying.", 409);
  }

  const internalOrderId = `STU-${crypto.randomBytes(12).toString("hex")}`;

  let attempt;

  try {
    attempt = await Attempt.create({
      checkoutSource: "student_portal",
      ownerId,
      studentId,
      provider: "razorpay",
      environment,
      internalOrderId,
      providerOrderId: `reserved_${internalOrderId}`,
      amount: amountPaise / 100,
      currency: "INR",
      status: "created",
      providerStatus: "reserved",
      clientRequestId: requestId,
    });
  } catch (error) {
    if (error.code === 11000) {
      throw checkoutError("A payment request is already active.", 409);
    }

    throw error;
  }

  try {
    const order = await createRazorpayOrder({
      credentials,
      amountPaise,
      receipt: internalOrderId,
      notes: {
        studentId: String(studentId),
        ownerId: String(ownerId),
      },
    });

    attempt.providerOrderId = order.providerOrderId;
    attempt.providerStatus = order.status;
    attempt.status = "pending";

    await attempt.save();
  } catch (error) {
    console.error("[Student Razorpay] Order creation requires review:", internalOrderId);

    throw checkoutError("Payment setup could not be confirmed. Contact your institute before retrying.", 503);
  }

  return {
    attemptId: attempt.id,
    orderId: attempt.providerOrderId,
    amount: amountPaise,
    currency: "INR",
    keyId: credentials.keyId,
  };
}

export async function confirmStudentRazorpayCheckout({ student, orderId, paymentId, signature }) {
  const attempt = await Attempt.findOne({
    ownerId: student.ownerId,
    studentId: student._id,
    provider: "razorpay",
    providerOrderId: orderId,
  });

  if (!attempt) {
    throw checkoutError("Payment attempt not found.", 404);
  }

  const settings = await loadGatewaySettings(student.ownerId);

  const credentials = razorpayCredentials(settings, attempt.environment);

  const validSignature = verifyRazorpayCheckoutSignature({
    orderId: attempt.providerOrderId,
    paymentId,
    signature,
    keySecret: credentials.keySecret,
  });

  if (!validSignature) {
    throw checkoutError("Payment signature verification failed.");
  }

  const payment = await fetchRazorpayPayment({
    credentials,
    paymentId,
  });

  if (payment.order_id !== attempt.providerOrderId || payment.currency !== "INR" || Number(payment.amount) !== Math.round(attempt.amount * 100) || Number(payment.amount_refunded || 0) !== 0) {
    throw checkoutError("Payment details could not be verified.");
  }

  if (payment.status !== "captured") {
    return {
      status: "pending",
      message: "Payment capture is awaiting confirmation.",
    };
  }

  const result = await finalizeGatewayPayment({
    attemptId: attempt._id,
    providerPaymentId: payment.id,
    providerStatus: payment.status,
    paymentMethod: payment.method,
    source: "student_portal_checkout",
  });

  return {
    status: result.attempt.status,
    paymentId: result.payment?._id || null,
    receiptNumber: result.payment?.receiptNumber || null,
  };
}
