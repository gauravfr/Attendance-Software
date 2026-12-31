import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import morgan from "morgan";
import path from "path";
import { fileURLToPath } from "url";
import authRoutes from "./routes/authRoutes.js";
import subscriptionRoutes, { razorpayWebhook } from "./routes/subscriptionRoutes.js";
import billingRoutes from "./routes/billingRoutes.js";
import advancedBillingRoutes from "./routes/advancedBillingRoutes.js";
import gatewaySettingsRoutes from "./routes/gatewaySettingsRoutes.js";
import studentGatewayRoutes from "./routes/studentGatewayRoutes.js";
import studentGatewayWebhookRoutes from "./routes/studentGatewayWebhookRoutes.js";
import settingsRoutes from "./routes/settingsRoutes.js";
import paymentSettingsRoutes from "./routes/paymentSettingsRoutes.js";
import cashfreeSettingsRoutes from "./routes/cashfreeSettingsRoutes.js";
import studentBillingRoutes from "./routes/studentBillingRoutes.js";
import onboardingRoutes from "./routes/onboardingRoutes.js";
import feeRequestRoutes from "./routes/feeRequestRoutes.js";
import subjectRoutes from "./routes/subjectRoutes.js";
import classSubjectRoutes from "./routes/classSubjectRoutes.js";
import attendanceRoutes from "./routes/attendanceRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import studentAuthRoutes from "./routes/studentAuthRoutes.js";
import studentAccessRoutes from "./routes/studentAccessRoutes.js";
import studentPortalRoutes from "./routes/studentPortalRoutes.js";
import { apiLimiter } from "./middleware/rateLimiters.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { uploadsRoot } from "./services/logoStorageService.js";
const app = express(),
  root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../client");
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));
if (process.env.NODE_ENV !== "test") {
  app.use(
    morgan(process.env.NODE_ENV === "production" ? "combined" : "dev", {
      skip: (req) => /^\/(?:s|student\/setup(?:\.html)?)\/?$/.test(req.path),
    }),
  );
}
app.post("/api/subscriptions/webhook", express.raw({ type: "application/json", limit: "1mb" }), razorpayWebhook);
app.use("/api/student-payment-webhooks", express.raw({ type: "application/json", limit: "1mb" }), studentGatewayWebhookRoutes);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser(process.env.COOKIE_SECRET));
app.use(
  "/uploads/logos",
  express.static(uploadsRoot, {
    dotfiles: "deny",
    fallthrough: false,
    index: false,
    maxAge: process.env.NODE_ENV === "production" ? "1d" : 0,
    setHeaders: (res) => res.setHeader("X-Content-Type-Options", "nosniff"),
  }),
);
app.use("/api", apiLimiter);
app.get("/api/health", (req, res) => res.json({ success: true, message: "ClassesPro API is healthy", data: { environment: process.env.NODE_ENV || "development" } }));
app.use("/api/auth", authRoutes);
app.use("/api/student-auth", studentAuthRoutes);
app.use("/api/student-access", studentAccessRoutes);
app.use("/api/student-portal", studentPortalRoutes);
app.use("/api/subscriptions", subscriptionRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/payment-settings", paymentSettingsRoutes);
app.use("/api/gateways", gatewaySettingsRoutes);
app.use("/api/student-payments", studentGatewayRoutes);
app.use("/api/students", studentBillingRoutes);
app.use("/api/cashfree", cashfreeSettingsRoutes);
app.use("/api/onboarding", onboardingRoutes);
app.use("/api/subjects", subjectRoutes);
app.use("/api/classes", classSubjectRoutes);
app.use("/api/attendance", attendanceRoutes);
app.use("/api/fee-requests", feeRequestRoutes);
app.use("/api/billing", billingRoutes);
app.use("/api/billing", advancedBillingRoutes);
app.use("/api/admin", adminRoutes);
app.get(["/s", "/student/setup.html", "/student/setup"], (req, res) => {
  res.set({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
  });

  res.sendFile(path.join(root, "student", "setup.html"), { cacheControl: false });
});

app.use(express.static(root, { extensions: ["html"] }));
app.use("/api", notFound);
app.get("*", (req, res) => res.sendFile(path.join(root, "index.html")));
app.use(errorHandler);
export default app;
