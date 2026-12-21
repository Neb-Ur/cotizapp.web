import pg from "pg";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { randomUUID } from "node:crypto";
import { neonPoolOptions } from "../lib/database/neon-connection.js";
import { TERMS_VERSION } from "../lib/automotive/domain.js";
process.loadEnvFile(
  process.env.AUTO_VALIDATION_ENV || "tmp/automotive/validation.env",
);
if (
  !/^rfc-auto-validation-/.test(process.env.NEON_BRANCH || "") ||
  process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099"
)
  throw new Error("ISOLATED_VALIDATION_REQUIRED");
const options = neonPoolOptions(process.env.DATABASE_URL);
if (options.host !== process.env.AUTO_VALIDATION_HOST)
  throw new Error("VALIDATION_HOST_MISMATCH");
const pool = new pg.Pool({ ...options, max: 1 });
const auth = getAuth(
  getApps()[0] || initializeApp({ projectId: "cotizapp-d71c8" }),
);
try {
  for (const [uid, role] of [
    ["mvp-buyer", "comprador"],
    ["mvp-vendor", "comprador"],
    ["mvp-other", "comprador"],
    ["mvp-admin", "admin"],
  ]) {
    try {
      await auth.createUser({
        uid,
        email: uid + "@example.test",
        password: "TrovioQA2026!only",
        emailVerified: true,
      });
    } catch (e) {
      if (
        e.code !== "auth/uid-already-exists" &&
        e.code !== "auth/email-already-exists"
      )
        throw e;
    }
    await pool.query(
      "INSERT INTO findi.users(id,role,name,email,account_status,auto_terms_version,auto_terms_at) VALUES($1,$2,$1,$3,'activo',$4,now()) ON CONFLICT(id) DO UPDATE SET role=$2,auto_terms_version=$4,account_status='activo',processing_blocked=false",
      [uid, role, uid + "@example.test", TERMS_VERSION],
    );
  }
  for (const [owner, name, type] of [
    ["mvp-vendor", "Desarmaduría de validación", "desarmaduria"],
    ["mvp-other", "Repuestos de validación", "repuestera"],
  ]) {
    const current = (
      await pool.query(
        "SELECT id FROM findi.stores WHERE owner_id=$1 AND business_type=$2",
        [owner, type],
      )
    ).rows[0];
    if (!current)
      await pool.query(
        "INSERT INTO findi.stores(id,owner_id,business_name,business_type,commune,public_phone,auto_status,auto_verified_at,auto_agreement_version,auto_profile) VALUES($1,$2,$3,$4,'Santiago','56912345678','activo',now(),$5,$6)",
        [
          randomUUID(),
          owner,
          name,
          type,
          TERMS_VERSION,
          { pickup: "Retiro de fixture local", whatsapp: true },
        ],
      );
    // Only the isolated emulator fixtures receive synthetic approvals.
    await pool.query(
      `WITH fixture AS (
        UPDATE findi.stores SET auto_profile=auto_profile || '{"verificationMethod":"video"}'::jsonb
        WHERE owner_id=$1 AND auto_verified_at IS NOT NULL
        RETURNING id,auto_verified_at
      )
      INSERT INTO findi.store_reviews(id,store_id,method,code_hash,expires_at,status,reviewed_at,reviewed_by,used_at)
      SELECT gen_random_uuid(),id,'video','fixture-'||id,now(),'verificado',auto_verified_at,'mvp-admin',auto_verified_at
      FROM fixture ON CONFLICT(code_hash) DO NOTHING`,
      [owner],
    );
  }
  console.log(
    "Four local Auth-emulator users and two businesses seeded in the isolated validation branch.",
  );
} finally {
  await pool.end();
}
