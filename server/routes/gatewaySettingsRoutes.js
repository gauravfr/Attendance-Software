import { Router } from "express";
import Settings from "../models/InstituteSettings.js";
import Attempt from "../models/GatewayPaymentAttempt.js";
import { authenticate, requireActiveSubscription, authorize } from "../middleware/auth.js";
import { gatewayConfigLimiter } from "../middleware/rateLimiters.js";
import { encryptCredential } from "../utils/credentialCrypto.js";
import { loadGatewaySettings, gatewayPublicStatus, razorpayCredentials, cashfreeCredentials } from "../services/gatewayCredentials.js";
import { testRazorpayConnection } from "../services/razorpayStudentGateway.js";
import { verifyCashfreeCredentials } from "../services/cashfreeService.js";
import { ok, fail } from "../utils/apiResponse.js";
const router = Router();
router.use(authenticate, requireActiveSubscription, authorize("institute", "superadmin"));
const status = async (ownerId) => gatewayPublicStatus(await loadGatewaySettings(ownerId));
const httpsBase = () => {
  try {
    const url = new URL(process.env.PUBLIC_APP_URL || process.env.CLIENT_URL || "");
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
};
const webhookSetup = (provider, ownerId) => {
  const base = httpsBase();
  return {
    url: base ? `${base}/api/student-payment-webhooks/${provider}?institute=${encodeURIComponent(ownerId)}` : null,
    publicHttpsConfigured: Boolean(base),
    automaticRegistration: false,
    instructions:
      provider === "razorpay"
        ? "Optional: Add this URL in Razorpay Dashboard → Webhooks, set the same webhook secret, and enable payment.captured, payment.failed and order.paid."
        : "Add this URL in Cashfree Dashboard → Developers → Webhooks and enable payment success, failed and user-dropped events.",
  };
};
const responseData = async (req) => ({ gateways: await status(req.user.id), webhookSetup: { razorpay: webhookSetup("razorpay", req.user.id), cashfree: webhookSetup("cashfree", req.user.id) } });
const rotationBlocked = async (ownerId, provider, environment) => Attempt.exists({ ownerId, provider, environment, status: { $in: ["created", "pending", "reconciliation_required"] } });
router.get("/", async (req, res) => ok(res, "Gateway settings loaded", await responseData(req)));
router.put("/razorpay", gatewayConfigLimiter, async (req, res) => {
  const { environment = "test", keyId, keySecret, webhookSecret = "" } = req.body || {};

  const cleanKeyId = String(keyId || "").trim();

  const cleanKeySecret = typeof keySecret === "string" ? keySecret.trim() : "";

  const cleanWebhookSecret = typeof webhookSecret === "string" ? webhookSecret.trim() : "";

  if (
    !["test", "live"].includes(environment) ||
    !/^rzp_(test|live)_[A-Za-z0-9]+$/.test(cleanKeyId) ||
    !cleanKeyId.startsWith(`rzp_${environment}_`) ||
    cleanKeySecret.length < 8 ||
    cleanKeySecret.length > 512 ||
    (cleanWebhookSecret && (cleanWebhookSecret.length < 8 || cleanWebhookSecret.length > 512))
  ) {
    return fail(res, "Enter valid Razorpay credentials.", [], 422);
  }

  const existing = await loadGatewaySettings(req.user.id);

  if (existing && (await rotationBlocked(req.user.id, "razorpay", environment))) {
    return fail(res, "Reconcile pending payments before replacing credentials.", [], 409);
  }

  const verified = await testRazorpayConnection({
    keyId: cleanKeyId,
    keySecret: cleanKeySecret,
  });

  if (!verified.verified) {
    return fail(res, verified.message, [], 422);
  }

  const live = environment === "live";
  const now = new Date();

  const set = {
    razorpayEnvironment: environment,
    razorpayEnabled: true,
    razorpayConnectionStatus: "connected",
    razorpayConnectedAt: now,
    razorpayApiVerifiedAt: now,
    razorpayWebhookVerifiedAt: null,

    [live ? "razorpayLiveKeyId" : "razorpayTestKeyId"]: cleanKeyId,

    [live ? "razorpayLiveKeySecretEncrypted" : "razorpayTestKeySecretEncrypted"]: encryptCredential(cleanKeySecret),
  };

  if (cleanWebhookSecret) {
    set[live ? "razorpayLiveWebhookSecretEncrypted" : "razorpayTestWebhookSecretEncrypted"] = encryptCredential(cleanWebhookSecret);
  }

  await Settings.findOneAndUpdate(
    { ownerId: req.user.id },
    {
      $set: set,
      $setOnInsert: {
        ownerId: req.user.id,
        instituteName: req.user.instituteName,
      },
    },
    {
      upsert: true,
      runValidators: true,
    },
  );

  return ok(res, "Razorpay connected successfully. Webhook setup is optional.", await responseData(req));
});

router.post("/razorpay/test", gatewayConfigLimiter, async (req, res) => {
  const settings = await loadGatewaySettings(req.user.id);

  if (!settings) {
    return fail(res, "Save Razorpay credentials first.", [], 422);
  }

  let credentials;

  try {
    credentials = razorpayCredentials(settings);
  } catch (error) {
    return fail(res, error.message, [], 422);
  }

  const result = await testRazorpayConnection(credentials);

  const disconnected = settings.razorpayConnectionStatus === "disabled";

  const now = new Date();

  const update = {
    razorpayEnabled: result.verified && !disconnected,

    razorpayConnectionStatus: disconnected ? "disabled" : result.verified ? "connected" : "error",

    razorpayApiVerifiedAt: result.verified ? now : null,

    razorpayConnectedAt: result.verified && !disconnected ? settings.razorpayConnectedAt || now : null,
  };

  await Settings.updateOne(
    {
      _id: settings._id,
      razorpayEnvironment: settings.razorpayEnvironment,
      razorpayConnectionStatus: settings.razorpayConnectionStatus,
    },
    {
      $set: update,
    },
  );

  if (!result.verified) {
    return fail(res, result.message, [], 422);
  }

  return ok(res, disconnected ? "Credentials verified. Reconnect Razorpay to enable payments." : "Razorpay is ready for payments.", await responseData(req));
});

router.delete("/razorpay", gatewayConfigLimiter, async (req, res) => {
  await Settings.updateOne({ ownerId: req.user.id }, { $set: { razorpayEnabled: false, razorpayConnectionStatus: "disabled", razorpayConnectedAt: null, defaultStudentGateway: "upi" } });
  ok(res, "Razorpay disconnected. Credentials and historical payment verification data were preserved.");
});
router.put("/cashfree", gatewayConfigLimiter, async (req, res) => {
  const { environment = "sandbox", clientId, clientSecret } = req.body || {};
  if (
    !["sandbox", "production"].includes(environment) ||
    typeof clientId !== "string" ||
    !clientId.trim() ||
    clientId.length > 512 ||
    typeof clientSecret !== "string" ||
    clientSecret.length < 8 ||
    clientSecret.length > 512
  )
    return fail(res, "Enter valid Cashfree credentials.", [], 422);
  const existing = await loadGatewaySettings(req.user.id);
  if (existing && (await rotationBlocked(req.user.id, "cashfree", environment)))
    return fail(res, "Credentials cannot be replaced while this environment has pending or reconciliation-required payments. Reconcile them first.", [], 409);
  const production = environment === "production",
    set = {
      cashfreeEnvironment: environment,
      cashfreeEnabled: false,
      cashfreeConnectionStatus: "pending",
      cashfreeConnectedAt: null,
      cashfreeApiVerifiedAt: null,
      cashfreeWebhookVerifiedAt: null,
      [production ? "cashfreeProductionClientIdEncrypted" : "cashfreeSandboxClientIdEncrypted"]: encryptCredential(clientId.trim()),
      [production ? "cashfreeProductionClientSecretEncrypted" : "cashfreeSandboxClientSecretEncrypted"]: encryptCredential(clientSecret.trim()),
    };
  await Settings.findOneAndUpdate({ ownerId: req.user.id }, { $set: set, $setOnInsert: { ownerId: req.user.id, instituteName: req.user.instituteName } }, { upsert: true, runValidators: true });
  await verifyCashfreeCredentials({ environment });
  ok(res, "Cashfree credentials saved securely. API verification remains pending; no test order was created.", await responseData(req));
});
router.post("/cashfree/test", gatewayConfigLimiter, async (req, res) => {
  const settings = await loadGatewaySettings(req.user.id);
  if (!settings) return fail(res, "Save Cashfree credentials first.", [], 422);
  try {
    cashfreeCredentials(settings);
  } catch (error) {
    return fail(res, error.message, [], 422);
  }
  const result = await verifyCashfreeCredentials({ environment: settings.cashfreeEnvironment });
  await Settings.updateOne({ _id: settings._id }, { $set: { cashfreeEnabled: false, cashfreeConnectionStatus: "pending", cashfreeApiVerifiedAt: null, cashfreeConnectedAt: null } });
  ok(res, result.message, await responseData(req));
});
router.delete("/cashfree", gatewayConfigLimiter, async (req, res) => {
  await Settings.updateOne({ ownerId: req.user.id }, { $set: { cashfreeEnabled: false, cashfreeConnectionStatus: "disabled", cashfreeConnectedAt: null, defaultStudentGateway: "upi" } });
  ok(res, "Cashfree disconnected. Credentials and historical payment verification data were preserved.");
});
router.put("/default", async (req, res) => {
  const gateway = req.body?.gateway;
  if (!["razorpay", "cashfree", "upi"].includes(gateway)) return fail(res, "Select a supported gateway.", [], 422);
  const settings = await loadGatewaySettings(req.user.id),
    available =
      gateway === "razorpay"
        ? settings?.razorpayEnabled && settings?.razorpayConnectionStatus === "connected"
        : gateway === "cashfree"
          ? settings?.cashfreeEnabled && settings?.cashfreeConnectionStatus === "connected"
          : settings?.enableStudentUpiPayments && settings?.upiId;
  if (!available) return fail(res, "This payment method is not fully verified and ready.", [], 422);
  await Settings.updateOne({ _id: settings._id }, { $set: { defaultStudentGateway: gateway } });
  ok(res, "Default student payment gateway updated", { gateways: await status(req.user.id) });
});
export default router;
