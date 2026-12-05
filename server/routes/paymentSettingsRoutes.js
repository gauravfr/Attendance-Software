import { Router } from "express";
import Settings from "../models/InstituteSettings.js";
import { authenticate, requireActiveSubscription } from "../middleware/auth.js";
import { initializeInstituteWorkspace } from "../services/workspaceService.js";
import { isValidUpiId } from "../services/upiService.js";
import { ok, fail } from "../utils/apiResponse.js";
const router = Router();
router.use(authenticate, requireActiveSubscription);
const fields = [
  "paymentAccountName",
  "upiId",
  "upiMerchantName",
  "accountHolderName",
  "bankName",
  "paymentMobile",
  "defaultPaymentNote",
  "enableStudentUpiPayments",
  "showGooglePayButton",
  "showUpiQrCode",
  "requirePaymentProof",
  "paymentInstructions",
];
router.get("/", async (req, res) => {
  const settings = await initializeInstituteWorkspace(req.user.id, req.user.instituteName),
    paymentSettings = {};
  fields.forEach((key) => (paymentSettings[key] = settings[key]));
  paymentSettings.paymentAccountStatus = settings.paymentAccountStatus;
  ok(res, "Payment settings loaded", { settings: paymentSettings });
});
router.put("/", async (req, res) => {
  const safe = {};
  fields.forEach((key) => {
    if (key in req.body) safe[key] = req.body[key];
  });
  if (safe.upiId && !isValidUpiId(safe.upiId)) return fail(res, "Enter a valid UPI ID such as name@bank.", [], 422);
  const current = await Settings.findOne({ ownerId: req.user.id });
  if ("upiId" in safe && safe.upiId !== current?.upiId) safe.paymentAccountStatus = safe.upiId ? "pending_verification" : "not_configured";
  if (safe.enableStudentUpiPayments === false) safe.paymentAccountStatus = "disabled";
  const settings = await Settings.findOneAndUpdate(
    { ownerId: req.user.id },
    { $set: safe, $setOnInsert: { ownerId: req.user.id, instituteName: req.user.instituteName } },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  const paymentSettings = {};
  fields.forEach((key) => (paymentSettings[key] = settings[key]));
  paymentSettings.paymentAccountStatus = settings.paymentAccountStatus;
  ok(res, "Payment settings saved", { settings: paymentSettings });
});
export default router;
