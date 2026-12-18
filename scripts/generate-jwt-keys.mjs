// Generates the RS256 key pair Convex Auth needs.
// Usage:
//   node scripts/generate-jwt-keys.mjs            -> prints JWT_PRIVATE_KEY=... and JWKS=... (for manual dashboard use)
//   node scripts/generate-jwt-keys.mjs --out dir  -> writes dir/JWT_PRIVATE_KEY and dir/JWKS (no stdout secrets)
import { exportJWK, exportPKCS8, generateKeyPair } from "jose";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const keys = await generateKeyPair("RS256", { extractable: true });
const privateKey = await exportPKCS8(keys.privateKey);
const publicKey = await exportJWK(keys.publicKey);
const jwks = JSON.stringify({ keys: [{ use: "sig", ...publicKey }] });
// Convex Auth convention: newlines in the PEM replaced by spaces.
const pk = privateKey.trimEnd().replace(/\n/g, " ");

const outIdx = process.argv.indexOf("--out");
if (outIdx > -1) {
  const dir = process.argv[outIdx + 1];
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(join(dir, "JWT_PRIVATE_KEY"), pk, { mode: 0o600 });
  writeFileSync(join(dir, "JWKS"), jwks, { mode: 0o600 });
} else {
  process.stdout.write(`JWT_PRIVATE_KEY="${pk}"\nJWKS=${jwks}\n`);
}
