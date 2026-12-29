import { createHash, randomBytes } from "node:crypto";

/** 256-bit random token for the session cookie. */
export const newToken = () => randomBytes(32).toString("base64url");
/** What is stored in the database: a hash of the cookie token. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
