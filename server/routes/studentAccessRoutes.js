import { Router } from "express";
import crypto from "node:crypto";
import Student from "../models/Student.js";
import StudentAuth from "../models/StudentAuth.js";
import Settings from "../models/InstituteSettings.js";
import { authenticate, requireActiveSubscription } from "../middleware/auth.js";
import { hashToken } from "../utils/security.js";
import { ok, fail } from "../utils/apiResponse.js";

const router = Router();
router.use(authenticate, requireActiveSubscription);
const owner = (req) => ({ ownerId: req.user.id });
async function portalCode(ownerId) {
  let settings = await Settings.findOne({ ownerId });
  if (!settings) settings = await Settings.create({ ownerId });
  if (settings.studentPortalCode) return settings.studentPortalCode;
  for (let i = 0; i < 5; i++) {
    const code = `CP-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    try {
      settings.studentPortalCode = code;
      await settings.save();
      return code;
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }
  throw new Error("Could not allocate a unique student portal code");
}
async function student(req, res) {
  const item = await Student.findOne({ _id: req.params.id, ...owner(req) });
  if (!item) fail(res, "Student not found or access unavailable.", [], 404);
  return item;
}
const safe = (account) => ({
  enabled: Boolean(account) && account.status !== "disabled",
  status: account?.status || "not_enabled",
  lastLoginAt: account?.lastLoginAt || null,
  passwordChangedAt: account?.passwordChangedAt || null,
  setupLinkExpiresAt: account?.setupTokenExpiresAt || null,
  setupLinkExpired: Boolean(account?.setupTokenExpiresAt && account.setupTokenExpiresAt <= new Date()),
});
router.get("/:id", async (req, res) => {
  const item = await student(req, res);
  if (!item) return;
  const [account, code] = await Promise.all([StudentAuth.findOne({ ...owner(req), studentId: item.id }).select("+setupTokenExpiresAt"), portalCode(req.user.id)]);
  ok(res, "Student portal access loaded", { access: safe(account), instituteCode: code });
});

router.post("/:id/enable", async (req, res, next) => {
  try {
    const item = await student(req, res);

    if (!item) return;

    const base = process.env.CLIENT_URL?.replace(/\/+$/, "");

    if (!base) {
      return fail(res, "CLIENT_URL is not configured.", [], 500);
    }

    const token = crypto.randomBytes(32).toString("base64url");

    const expiresAt = new Date(Date.now() + 30 * 60_000);

    const code = await portalCode(req.user.id);

    const account = await StudentAuth.findOneAndUpdate(
      {
        ...owner(req),
        studentId: item.id,
      },
      {
        $set: {
          status: "pending_setup",
          setupTokenHash: hashToken(token),
          setupTokenExpiresAt: expiresAt,
          enabledBy: req.user.id,
          disabledAt: null,
        },
        $inc: {
          sessionVersion: 1,
        },
      },
      {
        new: true,
        upsert: true,
        setDefaultsOnInsert: true,
      },
    );

    const setupUrl = `${base}/s#${token}`;

    res.set("Cache-Control", "no-store");

    return ok(res, "Secure setup link generated.", {
      access: safe(account),
      instituteCode: code,
      setupUrl,
      expiresAt,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/revoke", async (req, res) => {
  const item = await student(req, res);
  if (!item) return;
  const account = await StudentAuth.findOneAndUpdate({ ...owner(req), studentId: item.id }, { $inc: { sessionVersion: 1 } }, { new: true });
  return account ? ok(res, "All student sessions revoked.", { access: safe(account) }) : fail(res, "Student portal access is not enabled.", [], 404);
});
router.delete("/:id", async (req, res) => {
  const item = await student(req, res);
  if (!item) return;
  const account = await StudentAuth.findOneAndUpdate(
    { ...owner(req), studentId: item.id },
    { $set: { status: "disabled", setupTokenHash: null, setupTokenExpiresAt: null, disabledAt: new Date() }, $inc: { sessionVersion: 1 } },
    { new: true },
  );
  return account ? ok(res, "Student portal access disabled.", { access: safe(account) }) : fail(res, "Student portal access is not enabled.", [], 404);
});
export default router;
