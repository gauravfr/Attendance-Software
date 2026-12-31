import Attempt from "../models/GatewayPaymentAttempt.js";

import { loadGatewaySettings, razorpayCredentials } from "./gatewayCredentials.js";

import { fetchRazorpayOrderPayments } from "./razorpayStudentGateway.js";

import { finalizeGatewayPayment } from "./gatewayPaymentFinalizer.js";

let running = false;
let timer = null;

export async function reconcileRazorpayPayments() {
  if (running) return;

  running = true;

  try {
    const attempts = await Attempt.find({
      provider: "razorpay",
      status: {
        $in: ["created", "pending", "failed"],
      },
      updatedAt: {
        $gte: new Date(Date.now() - 7 * 86400000),
      },
    })
      .sort({ lastReconciledAt: 1, createdAt: 1 })
      .limit(25);

    for (const attempt of attempts) {
      try {
        await Attempt.updateOne(
          { _id: attempt._id },
          {
            $set: {
              lastReconciledAt: new Date(),
            },
          },
          { timestamps: false },
        );

        const settings = await loadGatewaySettings(attempt.ownerId);

        if (!settings) continue;

        const credentials = razorpayCredentials(settings, attempt.environment);

        const payments = await fetchRazorpayOrderPayments({
          credentials,
          orderId: attempt.providerOrderId,
        });

        const captured = payments.filter((payment) => payment.status === "captured");

        if (captured.length !== 1) continue;

        const payment = captured[0];

        if (payment.order_id !== attempt.providerOrderId || payment.currency !== "INR" || Number(payment.amount) !== Math.round(attempt.amount * 100) || Number(payment.amount_refunded || 0) !== 0) {
          continue;
        }

        await finalizeGatewayPayment({
          attemptId: attempt._id,
          providerPaymentId: payment.id,
          providerStatus: payment.status,
          paymentMethod: payment.method,
          source: "automatic_reconciliation",
        });

        console.log("[Razorpay] Payment reconciled:", attempt.internalOrderId);
      } catch (error) {
        console.error("[Razorpay] Reconciliation failed:", attempt.internalOrderId);
      }
    }
  } catch (error) {
    console.error("[Razorpay] Reconciliation job failed.");
  } finally {
    running = false;
  }
}

export function startRazorpayReconciliation() {
  if (timer) return;

  timer = setInterval(reconcileRazorpayPayments, 60000);

  timer.unref();

  console.log("[Razorpay] Automatic reconciliation started.");
}
