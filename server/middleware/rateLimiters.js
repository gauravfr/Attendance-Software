import rateLimit from "express-rate-limit";
const make = (windowMs, max, message) => rateLimit({ windowMs, max, standardHeaders: true, legacyHeaders: false, message: { success: false, message, errors: [] } });
export const authLimiter = make(15 * 60_000, 30, "Too many authentication attempts. Try again later.");
export const studentLoginLimiter = make(15 * 60_000, 12, "Too many student authentication attempts. Try again later.");
export const otpLimiter = make(10 * 60_000, 8, "Too many OTP requests. Try again later.");
export const apiLimiter = make(15 * 60_000, 600, "Too many requests. Try again later.");
export const gatewayConfigLimiter = make(60 * 60_000, 20, "Too many gateway configuration attempts. Try again later.");
export const studentPaymentLimiter = make(60_000, 10, "Too many payment requests. Please try again later.");
