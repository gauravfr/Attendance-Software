import crypto from "node:crypto";

function getKey() {
  const hex = process.env.PAYMENT_CREDENTIAL_ENCRYPTION_KEY || process.env.CASHFREE_CREDENTIAL_ENCRYPTION_KEY;

  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error("Invalid payment credential encryption key");
  }

  return Buffer.from(hex, "hex");
}

export function encryptCredential(value) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error("Credential cannot be empty");
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKey(), iv);

  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);

  const tag = cipher.getAuthTag();

  return ["v1", iv.toString("hex"), tag.toString("hex"), encrypted.toString("hex")].join(":");
}

export function decryptCredential(payload) {
  const parts = String(payload || "").split(":");

  if (parts.length !== 4 || parts[0] !== "v1" || !/^[0-9a-f]{24}$/i.test(parts[1]) || !/^[0-9a-f]{32}$/i.test(parts[2]) || !/^(?:[0-9a-f]{2})+$/i.test(parts[3])) {
    throw new Error("Invalid encrypted credential");
  }

  const [, iv, tag, encrypted] = parts;

  const decipher = crypto.createDecipheriv("aes-256-gcm", getKey(), Buffer.from(iv, "hex"));

  decipher.setAuthTag(Buffer.from(tag, "hex"));

  return Buffer.concat([decipher.update(Buffer.from(encrypted, "hex")), decipher.final()]).toString("utf8");
}
