import crypto from "node:crypto";

export function encryptField(keyB64, plaintext) {
  const key = Buffer.from((keyB64 || "").trim(), "base64");
  if (key.length !== 32) {
    throw new Error(`AES_KEY_B64 deve ter 32 bytes (recebido: ${key.length})`);
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(String(plaintext), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, enc, tag]).toString("base64");
}