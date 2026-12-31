import { Router } from "express";
import mongoose from "mongoose";
import Attempt from "../models/GatewayPaymentAttempt.js";
import Settings from "../models/InstituteSettings.js";
import { loadGatewaySettings, razorpayCredentials, cashfreeCredentials } from "../services/gatewayCredentials.js";
import { verifyRazorpayWebhook, fetchRazorpayPayment } from "../services/razorpayStudentGateway.js";
import { verifyCashfreeWebhook, fetchCashfreeOrder } from "../services/cashfreeService.js";
import { finalizeGatewayPayment } from "../services/gatewayPaymentFinalizer.js";
const router = Router(),
  parsed = (req) => JSON.parse(req.body.toString("utf8"));
const ownerHint = (req) => (mongoose.isValidObjectId(req.query.institute) ? req.query.institute : null);
async function markWebhookVerified(settings, provider) {
  const prefix = provider === "razorpay" ? "razorpay" : "cashfree";

  const now = new Date();

  if (provider === "razorpay") {
    await Settings.updateOne(
      { _id: settings._id },
      {
        $set: {
          razorpayWebhookVerifiedAt: now,
        },
      },
    );

    return;
  }

  const apiVerified = Boolean(settings[`${prefix}ApiVerifiedAt`]);

  await Settings.updateOne(
    {
      _id: settings._id,
      [`${prefix}ConnectionStatus`]: {
        $ne: "disabled",
      },
    },
    {
      $set: {
        [`${prefix}WebhookVerifiedAt`]: now,
        [`${prefix}Enabled`]: apiVerified,
        [`${prefix}ConnectionStatus`]: apiVerified ? "connected" : "pending",
        [`${prefix}ConnectedAt`]: apiVerified ? now : null,
      },
    },
  );
}
router.post("/razorpay", async (req, res, next) => {
  try {
    const payload = parsed(req),
      paymentEntity = payload?.payload?.payment?.entity,
      orderEntity = payload?.payload?.order?.entity,
      providerOrderId = paymentEntity?.order_id || orderEntity?.id,
      attempt = providerOrderId ? await Attempt.findOne({ provider: "razorpay", providerOrderId }) : null,
      hint = ownerHint(req);
    if (attempt && hint && String(attempt.ownerId) !== String(hint)) return res.status(403).json({ success: false, message: "Webhook owner mapping mismatch" });
    const ownerId = attempt?.ownerId || hint;
    if (!ownerId) return res.status(404).json({ success: false, message: "Unknown order" });
    const settings = await loadGatewaySettings(ownerId);
    if (!settings) return res.status(404).json({ success: false, message: "Merchant configuration not found" });
    const credentials = razorpayCredentials(settings, attempt?.environment || settings.razorpayEnvironment),
      signature = req.get("x-razorpay-signature");
    if (!credentials.webhookSecret || !verifyRazorpayWebhook({ rawBody: req.body, signature, webhookSecret: credentials.webhookSecret }))
      return res.status(401).json({ success: false, message: "Invalid webhook signature" });
    await markWebhookVerified(settings, "razorpay");
    if (!attempt) return res.json({ success: true, verifiedDelivery: true, message: "Authenticated Razorpay webhook delivery verified" });
    const eventId = req.get("x-razorpay-event-id") || `razorpay:${payload.event}:${paymentEntity?.id || providerOrderId}`;
    if (attempt.processedEventIds.includes(eventId)) return res.json({ success: true, duplicate: true });
    if (payload.event === "payment.failed") {
      if (attempt.status !== "verified")
        await Attempt.updateOne(
          {
            _id: attempt._id,
            status: {
              $in: ["created", "pending", "failed"],
            },
          },
          {
            $set: { status: "failed", providerStatus: paymentEntity?.status || "failed", failureCode: paymentEntity?.error_code, failureDescription: paymentEntity?.error_description },
            $addToSet: { processedEventIds: eventId },
            $push: { transitions: { status: "failed", source: "webhook", eventId } },
          },
        );
      return res.json({ success: true });
    }
    if (!["payment.captured", "order.paid"].includes(payload.event)) return res.json({ success: true, ignored: true });
    const paymentId = paymentEntity?.id;
    if (!paymentId) return res.status(409).json({ success: false, message: "Captured payment ID is missing" });
    const payment = await fetchRazorpayPayment({ credentials, paymentId });
    if (
      payment.order_id !== attempt.providerOrderId ||
      payment.currency !== "INR" ||
      Number(payment.amount) !== Math.round(attempt.amount * 100) ||
      payment.status !== "captured" ||
      Number(payment.amount_refunded || 0) !== 0
    )
      return res.status(409).json({ success: false, message: "Provider payment does not match the order" });
    await finalizeGatewayPayment({ attemptId: attempt._id, providerPaymentId: payment.id, providerStatus: payment.status, paymentMethod: payment.method, eventId, source: "webhook" });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});
router.post("/cashfree", async (req, res, next) => {
  try {
    const payload = parsed(req),
      providerOrderId = payload?.data?.order?.order_id,
      attempt = providerOrderId ? await Attempt.findOne({ provider: "cashfree", providerOrderId }) : null,
      hint = ownerHint(req);
    if (attempt && hint && String(attempt.ownerId) !== String(hint)) return res.status(403).json({ success: false, message: "Webhook owner mapping mismatch" });
    const ownerId = attempt?.ownerId || hint;
    if (!ownerId) return res.status(404).json({ success: false, message: "Unknown order" });
    const settings = await loadGatewaySettings(ownerId);
    if (!settings) return res.status(404).json({ success: false, message: "Merchant configuration not found" });
    const credentials = cashfreeCredentials(settings, attempt?.environment || settings.cashfreeEnvironment),
      signature = req.get("x-webhook-signature"),
      timestamp = req.get("x-webhook-timestamp");
    if (!verifyCashfreeWebhook({ rawBody: req.body, signature, timestamp, clientSecret: credentials.webhookSecret || credentials.clientSecret }))
      return res.status(401).json({ success: false, message: "Invalid webhook signature" });
    await markWebhookVerified(settings, "cashfree");
    if (!attempt) return res.json({ success: true, verifiedDelivery: true, message: "Authenticated Cashfree webhook delivery verified" });
    const paymentEntity = payload?.data?.payment,
      eventId = `cashfree:${paymentEntity?.cf_payment_id || providerOrderId}:${payload.type || paymentEntity?.payment_status}`;
    if (attempt.processedEventIds.includes(eventId)) return res.json({ success: true, duplicate: true });
    if (paymentEntity?.payment_status === "FAILED") {
      if (attempt.status !== "verified")
        await Attempt.updateOne(
          { _id: attempt._id },
          {
            $set: { status: "failed", providerStatus: "FAILED", failureCode: paymentEntity?.payment_message },
            $addToSet: { processedEventIds: eventId },
            $push: { transitions: { status: "failed", source: "webhook", eventId } },
          },
        );
      return res.json({ success: true });
    }
    if (paymentEntity?.payment_status !== "SUCCESS") return res.json({ success: true, ignored: true });
    const order = await fetchCashfreeOrder({ ...credentials, environment: attempt.environment, orderId: attempt.providerOrderId });
    if (order.order_id !== attempt.providerOrderId || order.order_currency !== "INR" || Number(order.order_amount) !== attempt.amount || order.order_status !== "PAID")
      return res.status(409).json({ success: false, message: "Provider order does not match the payment attempt" });
    await finalizeGatewayPayment({ attemptId: attempt._id, providerPaymentId: String(paymentEntity.cf_payment_id), providerStatus: "SUCCESS", eventId, source: "webhook" });
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});
export default router;
