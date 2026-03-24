import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const AES_ALGORITHM = "aes-256-gcm";
const IV_BYTE_LENGTH = 12;

function getConfigSecret() {
  const secret = process.env.APP_CONFIG_SECRET?.trim();

  if (!secret) {
    throw new Error("Missing required environment variable: APP_CONFIG_SECRET");
  }

  return secret;
}

function deriveKey(secret: string) {
  return createHash("sha256").update(secret).digest();
}

export function encryptConfigSecret(value: string) {
  const iv = randomBytes(IV_BYTE_LENGTH);
  const cipher = createCipheriv(AES_ALGORITHM, deriveKey(getConfigSecret()), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [iv, authTag, encrypted].map((part) => part.toString("base64")).join(".");
}

export function decryptConfigSecret(payload: string) {
  const [ivPart, authTagPart, encryptedPart] = payload.split(".");

  if (!ivPart || !authTagPart || !encryptedPart) {
    throw new Error("Stored secret payload is invalid.");
  }

  const decipher = createDecipheriv(
    AES_ALGORITHM,
    deriveKey(getConfigSecret()),
    Buffer.from(ivPart, "base64"),
  );
  decipher.setAuthTag(Buffer.from(authTagPart, "base64"));

  return Buffer.concat([
    decipher.update(Buffer.from(encryptedPart, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
