import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
function key() {
  const k = process.env.INTEGRATION_ENCRYPTION_KEY;
  if (!k || !/^[0-9a-f]{64}$/i.test(k))
    throw new Error("A 32-byte integration encryption key is required");
  return Buffer.from(k, "hex");
}
export function encryptIntegration(value: unknown) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv),
    data = Buffer.concat([
      cipher.update(JSON.stringify(value), "utf8"),
      cipher.final(),
    ]);
  return [
    "v1",
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    data.toString("base64url"),
  ].join(".");
}
export function decryptIntegration<T>(value: string): T {
  const [version, iv, tag, data, ...rest] = value.split(".");
  if (version !== "v1" || rest.length || !data)
    throw new Error("Invalid encrypted integration");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key(),
    Buffer.from(iv, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return JSON.parse(
    Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8"),
  ) as T;
}
