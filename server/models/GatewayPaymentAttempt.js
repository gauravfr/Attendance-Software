import mongoose from "mongoose";

const transitionSchema = new mongoose.Schema(
  { status: { type: String, required: true }, at: { type: Date, default: Date.now }, source: { type: String, required: true }, eventId: String, note: String },
  { _id: false },
);
const schema = new mongoose.Schema(
  {
    checkoutSource: {
      type: String,
      enum: ["student_portal", "fee_request"],
      default: "fee_request",
    },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    feeRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "StudentFeeRequest", index: true },
    provider: { type: String, enum: ["razorpay", "cashfree"], required: true },
    environment: { type: String, enum: ["test", "live", "sandbox", "production"], required: true },
    internalOrderId: { type: String, required: true },
    providerOrderId: { type: String, required: true },
    providerPaymentId: { type: String },
    amount: { type: Number, required: true, min: 0.01 },
    currency: { type: String, enum: ["INR"], default: "INR" },
    status: { type: String, enum: ["created", "pending", "verified", "failed", "cancelled", "reconciliation_required", "refunded", "disputed"], default: "created" },
    providerStatus: String,
    checkoutSessionId: String,
    clientRequestId: { type: String, required: true },
    processedEventIds: { type: [String], default: [] },
    studentPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: "StudentPayment" },
    failureCode: String,
    failureDescription: String,
    lastReconciledAt: Date,
    transitions: { type: [transitionSchema], default: [] },
  },
  { timestamps: true },
);
schema.index({ ownerId: 1, internalOrderId: 1 }, { unique: true });
schema.index({ provider: 1, providerOrderId: 1 }, { unique: true });
schema.index({ provider: 1, providerPaymentId: 1 }, { unique: true, sparse: true });
schema.index({ ownerId: 1, clientRequestId: 1 }, { unique: true });
schema.index({ studentPaymentId: 1 }, { unique: true, sparse: true });
schema.index(
  {
    ownerId: 1,
    studentId: 1,
  },
  {
    name: "unique_active_student_checkout",
    unique: true,
    partialFilterExpression: {
      checkoutSource: "student_portal",
      status: {
        $in: ["created", "pending", "reconciliation_required"],
      },
    },
  },
);

export default mongoose.model("GatewayPaymentAttempt", schema);
