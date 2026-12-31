import { Router } from "express";
import mongoose from "mongoose";
import Payment from "../models/StudentPayment.js";
import FeeRequest from "../models/StudentFeeRequest.js";
import Attempt from "../models/GatewayPaymentAttempt.js";
import AttendanceRecord from "../models/AttendanceRecord.js";
import Settings from "../models/InstituteSettings.js";
import { authenticateStudent, requireStudentCsrf } from "../middleware/studentAuth.js";
import { calculateAttendanceSummary, countStatuses, defaultAttendanceSettings } from "../services/attendanceCalculationService.js";
import { loadGatewaySettings, gatewayPublicStatus } from "../services/gatewayCredentials.js";
import { createStudentRazorpayCheckout, confirmStudentRazorpayCheckout } from "../services/studentRazorpayCheckout.js";
import { ok, fail } from "../utils/apiResponse.js";
import { studentPaymentLimiter } from "../middleware/rateLimiters.js";

const router = Router();
router.use(authenticateStudent);
const scope = (req) => ({ ownerId: req.student.ownerId, studentId: req.student.id });
async function financial(req) {
  const payments = await Payment.find(scope(req)).sort({ paymentDate: -1 }).lean(),
    totalPaid = payments.reduce((sum, row) => sum + row.amount, 0);
  return { payments, totalPaid, remaining: Math.max(0, req.student.finalFees - totalPaid) };
}
async function attendance(req) {
  const records = await AttendanceRecord.find(scope(req))
      .populate("attendanceSessionId", "attendanceDate attendanceDateKey sessionIdentity teacherName")
      .populate("classId", "name standard division")
      .sort({ createdAt: -1 })
      .lean(),
    settings = { ...defaultAttendanceSettings, ...(await Settings.findOne({ ownerId: req.student.ownerId }).lean()) },
    summary = calculateAttendanceSummary(records, settings);
  return { records, summary: { ...summary, ...countStatuses(records) } };
}
router.get("/dashboard", async (req, res) => {
  const [fees, att] = await Promise.all([financial(req), attendance(req)]);
  ok(res, "Student dashboard loaded", {
    student: { name: req.student.name, studentId: req.student.studentId, classEnrollmentActive: req.student.classEnrollmentActive !== false },
    institute: { name: req.studentOwner.instituteName },
    class: req.student.classEnrollmentActive === false ? null : await req.student.populate("classId").then((x) => x.classId),
    fees: { assessed: req.student.finalFees, paid: fees.totalPaid, outstanding: fees.remaining },
    attendance: att.summary,
    recentPayments: fees.payments.slice(0, 5),
    recentAttendance: att.records.slice(0, 5),
  });
});
router.get("/attendance", async (req, res) => ok(res, "Attendance loaded", await attendance(req)));
router.get("/fees", async (req, res) => {
  const data = await financial(req),
    requests = await FeeRequest.find(scope(req)).sort({ createdAt: -1 }).lean();
  ok(res, "Fees loaded", {
    fees: {
      totalFees: req.student.totalFees,
      discount: req.student.discount,
      assessed: req.student.finalFees,
      paid: data.totalPaid,
      outstanding: data.remaining,
      status: data.remaining === 0 ? "Paid" : data.totalPaid ? "Partially Paid" : "Unpaid",
    },
    installments: data.payments,
    requests,
  });
});
router.get("/payments", async (req, res) => {
  const data = await financial(req),
    attempts = await Attempt.find(scope(req)).select("provider amount status providerStatus createdAt studentPaymentId").sort({ createdAt: -1 }).lean();
  ok(res, "Payments loaded", { payments: data.payments, attempts });
});
router.get("/receipts", async (req, res) =>
  ok(res, "Receipts loaded", { receipts: await Payment.find(scope(req)).select("receiptNumber paymentDate amount paymentMode paymentProvider transactionReference").sort({ paymentDate: -1 }).lean() }),
);
router.get("/receipts/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return fail(res, "Receipt not found.", [], 404);
  const payment = await Payment.findOne({ _id: req.params.id, ...scope(req) }).lean();
  if (!payment) return fail(res, "Receipt not found.", [], 404);
  const settings = await Settings.findOne({ ownerId: req.student.ownerId })
    .select("instituteName logoUrl address mobile email receiptThankYouHeading receiptThankYouMessage receiptFooter authorizedSignatory currency")
    .lean();
  ok(res, "Receipt loaded", {
    payment,
    student: {
      name: req.student.name,
      studentId: req.student.studentId,
      standard: req.student.standard,
      division: req.student.division,
      academicYear: req.student.academicYear,
      finalFees: req.student.finalFees,
    },
    settings,
  });
});
router.get("/profile", async (req, res) => {
  const item = await req.student.populate("classId");
  ok(res, "Profile loaded", {
    student: {
      name: item.name,
      studentId: item.studentId,
      guardianName: item.guardianName,
      mobile: item.mobile,
      email: item.email,
      admissionDate: item.admissionDate,
      academicYear: item.academicYear,
      standard: item.standard,
      division: item.division,
      enrollmentActive: item.classEnrollmentActive !== false,
      class: item.classEnrollmentActive === false ? null : item.classId,
    },
    institute: { name: req.studentOwner.instituteName },
  });
});
router.get("/payment-options", async (req, res) => {
  const data = await financial(req),
    settings = await loadGatewaySettings(req.student.ownerId),
    gateways = gatewayPublicStatus(settings),
    available = [];
  if (gateways.razorpay.enabled && gateways.razorpay.status === "connected") available.push({ id: "razorpay", label: "Razorpay" });
  if (gateways.cashfree.enabled && gateways.cashfree.status === "connected") available.push({ id: "cashfree", label: "Cashfree" });
  if (gateways.upi.enabled) available.push({ id: "upi", label: "Direct UPI", manual: true });
  ok(res, "Payment options loaded", {
    outstanding: data.remaining,
    available,
    note: available.length ? "Create or use an institute-issued payment request to continue securely." : "No verified payment method is currently available. Contact your institute.",
  });
});
router.post("/sessions/revoke", requireStudentCsrf, async (req, res) => {
  req.studentAuth.sessionVersion += 1;
  await req.studentAuth.save();
  res.clearCookie("student_token", { path: "/" });
  res.clearCookie("student_csrf", { path: "/" });
  ok(res, "All student sessions revoked.");
});

router.post("/razorpay/create-order", requireStudentCsrf, studentPaymentLimiter, async (req, res, next) => {
  try {
    const result = await createStudentRazorpayCheckout({
      student: req.student,
      amount: req.body?.amount,
      clientRequestId: req.body?.clientRequestId,
    });

    return ok(res, "Razorpay order created.", result, 201);
  } catch (error) {
    if (error.status) {
      return fail(res, error.message, [], error.status);
    }

    next(error);
  }
});

router.post("/razorpay/confirm", requireStudentCsrf, studentPaymentLimiter, async (req, res, next) => {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body || {};

    if (typeof razorpay_order_id !== "string" || typeof razorpay_payment_id !== "string" || typeof razorpay_signature !== "string") {
      return fail(res, "Invalid payment confirmation.", [], 422);
    }

    const result = await confirmStudentRazorpayCheckout({
      student: req.student,
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });

    return ok(res, "Payment status checked.", result);
  } catch (error) {
    if (error.status) {
      return fail(res, error.message, [], error.status);
    }

    next(error);
  }
});

export default router;
