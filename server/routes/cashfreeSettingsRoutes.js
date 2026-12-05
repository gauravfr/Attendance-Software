import { Router } from "express";
import Settings from "../models/InstituteSettings.js";
import { authenticate, requireActiveSubscription } from "../middleware/auth.js";
import { encryptCredential } from "../utils/credentialCrypto.js";
import { decryptCredential } from "../utils/credentialCrypto.js";
import { verifyCashfreeCredentials } from "../services/cashfreeService.js";

const router = Router();

router.use(authenticate, requireActiveSubscription);

function publicSettings(settings) {
  return {
    enabled: settings?.cashfreeEnabled === true,
    environment: settings?.cashfreeEnvironment || "sandbox",
    merchantId: settings?.cashfreeMerchantId || "",
    connectionStatus: settings?.cashfreeConnectionStatus || "not_configured",
    connectedAt: settings?.cashfreeConnectedAt || null,
    hasCredentials: Boolean(settings?.cashfreeClientIdEncrypted && settings?.cashfreeClientSecretEncrypted),
  };
}

router.get("/settings", async (req, res, next) => {
  try {
    const settings = await Settings.findOne({
      ownerId: req.user.id,
    }).select("+cashfreeClientIdEncrypted +cashfreeClientSecretEncrypted");

    res.json({
      success: true,
      data: publicSettings(settings),
    });
  } catch (error) {
    next(error);
  }
});

router.put("/settings", async (req, res, next) => {
  try {
    const { clientId, clientSecret, merchantId = "", environment = "sandbox" } = req.body || {};

    if (
      typeof clientId !== "string" ||
      typeof clientSecret !== "string" ||
      !clientId.trim() ||
      !clientSecret.trim() ||
      clientId.length > 512 ||
      clientSecret.length > 512 ||
      typeof merchantId !== "string" ||
      merchantId.length > 128 ||
      !["sandbox", "production"].includes(environment)
    ) {
      return res.status(422).json({
        success: false,
        message: "Invalid Cashfree configuration",
      });
    }

    const settings = await Settings.findOneAndUpdate(
      { ownerId: req.user.id },
      {
        $set: {
          cashfreeClientIdEncrypted: encryptCredential(clientId.trim()),
          cashfreeClientSecretEncrypted: encryptCredential(clientSecret.trim()),
          cashfreeMerchantId: merchantId.trim(),
          cashfreeEnvironment: environment,
          cashfreeEnabled: false,
          cashfreeConnectionStatus: "pending",
          cashfreeConnectedAt: null,
        },
        $setOnInsert: {
          ownerId: req.user.id,
          instituteName: req.user.instituteName,
        },
      },
      {
        new: true,
        upsert: true,
        runValidators: true,
        setDefaultsOnInsert: true,
      },
    );

    res.json({
      success: true,
      message: "Credentials securely saved. Verification pending.",
      data: {
        enabled: false,
        environment: settings.cashfreeEnvironment,
        merchantId: settings.cashfreeMerchantId,
        connectionStatus: settings.cashfreeConnectionStatus,
        connectedAt: null,
        hasCredentials: true,
      },
    });
  } catch (error) {
    next(error);
  }
});

router.delete("/settings", async (req, res, next) => {
  try {
    await Settings.updateOne(
      { ownerId: req.user.id },
      {
        $unset: {
          cashfreeClientIdEncrypted: "",
          cashfreeClientSecretEncrypted: "",
        },
        $set: {
          cashfreeEnabled: false,
          cashfreeMerchantId: "",
          cashfreeConnectionStatus: "not_configured",
          cashfreeConnectedAt: null,
        },
      },
    );

    res.json({
      success: true,
      message: "Cashfree configuration removed",
    });
  } catch (error) {
    next(error);
  }
});

router.post("/verify", async (req, res, next) => {
  try {
    const settings = await Settings.findOne({
      ownerId: req.user.id,
    }).select("+cashfreeClientIdEncrypted +cashfreeClientSecretEncrypted");

    if (!settings?.cashfreeClientIdEncrypted || !settings?.cashfreeClientSecretEncrypted) {
      return res.status(422).json({
        success: false,
        message: "Save Cashfree credentials first",
      });
    }

    const result = await verifyCashfreeCredentials({
      clientId: decryptCredential(settings.cashfreeClientIdEncrypted),
      clientSecret: decryptCredential(settings.cashfreeClientSecretEncrypted),
      environment: settings.cashfreeEnvironment,
    });

    if (!result.verified) {
      await Settings.updateOne(
        { _id: settings._id },
        {
          $set: {
            cashfreeEnabled: false,
            cashfreeConnectionStatus: "error",
            cashfreeConnectedAt: null,
          },
        },
      );

      return res.status(422).json({
        success: false,
        message: result.message || "Cashfree verification failed",
      });
    }

    await Settings.updateOne(
      { _id: settings._id },
      {
        $set: {
          cashfreeEnabled: true,
          cashfreeConnectionStatus: "connected",
          cashfreeConnectedAt: new Date(),
        },
      },
    );

    res.json({
      success: true,
      message: "Cashfree merchant credentials verified",
      data: {
        environment: settings.cashfreeEnvironment,
        connectionStatus: "connected",
      },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
