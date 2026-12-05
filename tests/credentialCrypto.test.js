import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

import { encryptCredential, decryptCredential } from "../server/utils/credentialCrypto.js";

test("Cashfree credentials encrypt and decrypt securely", () => {
  const previousKey = process.env.CASHFREE_CREDENTIAL_ENCRYPTION_KEY;

  try {
    process.env.CASHFREE_CREDENTIAL_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");

    const secret = "test_cashfree_secret";
    const encrypted = encryptCredential(secret);

    assert.notEqual(encrypted, secret);
    assert.equal(decryptCredential(encrypted), secret);
    assert.notEqual(encryptCredential(secret), encrypted);

    const parts = encrypted.split(":");
    parts[2] = "0".repeat(32);

    assert.throws(() => decryptCredential(parts.join(":")));
  } finally {
    if (previousKey === undefined) {
      delete process.env.CASHFREE_CREDENTIAL_ENCRYPTION_KEY;
    } else {
      process.env.CASHFREE_CREDENTIAL_ENCRYPTION_KEY = previousKey;
    }
  }
});
