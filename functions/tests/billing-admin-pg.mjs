// Run only via bash functions/tests/billing-admin-pg.sh. No external database or provider.
import assert from "node:assert/strict";
import pg from "pg";
import { AutoService } from "./lib/automotive/service.js";
import { MercadoPagoBilling } from "./lib/automotive/billing.js";
import { TERMS_VERSION } from "./lib/automotive/domain.js";

const host = process.cwd() + "/socket";
assert.match(host, /^\/private\/tmp\/trovio-admin\.[A-Za-z0-9]{8}\/socket$/);
const pools = Array.from(
  { length: 3 },
  () =>
    new pg.Pool({
      host,
      port: 58474,
      user: "fixture",
      database: "postgres",
      max: 1,
      statement_timeout: 6000,
      connectionTimeoutMillis: 6000,
    }),
);
const [observer, checkout, moderator] = pools;
const vendor = { uid: "vendor", email: "vendor@example.test", verified: true };
const admin = { uid: "operator", admin: true, verified: true };
function barrier() {
  const arrived = Promise.withResolvers(),
    resume = Promise.withResolvers();
  return {
    hold() {
      arrived.resolve();
      return resume.promise;
    },
    open: resume.resolve,
    async wait() {
      let timer;
      try {
        await Promise.race([
          arrived.promise,
          new Promise(
            (_, reject) =>
              (timer = setTimeout(
                () => reject(Error("Barrier timeout")),
                5000,
              )),
          ),
        ]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
async function run(adminFirst) {
  await observer.query(
    "UPDATE findi.stores SET auto_private='{}',auto_profile='{}'",
  );
  const prepared = barrier(),
    snapshot = barrier(),
    post = barrier();
  let posts = 0;
  const a = new AutoService(checkout),
    b = new AutoService(moderator);
  a.billing = b.billing = new MercadoPagoBilling(
    "fixture",
    async (url, { method }) => {
      const path = new URL(url).pathname;
      if (method === "POST" && path === "/preapproval") {
        posts++;
        if (posts === 1) await post.hold();
        throw Error("Simulated response loss");
      }
      assert.equal(path, "/preapproval/search");
      return Response.json({ results: [], paging: { total: 0 } });
    },
    { mode: "hosted", collector: "123", application: "456" },
  );
  const commit = a.commitBilling.bind(a),
    owner = b.owner.bind(b);
  a.commitBilling = async (...args) => {
    if (args[3] === "claim") await prepared.hold();
    return commit(...args);
  };
  b.owner = async (...args) => {
    const store = await owner(...args);
    if (args[0].admin) await snapshot.hold();
    return store;
  };
  const start = (s) => s.startSubscription(vendor, "crecimiento");
  const outcome = (p) =>
    p.then(
      () => "ok",
      (e) => e.code || "error",
    );
  const pending = outcome(start(a));
  let moderation;
  try {
    await prepared.wait();
    moderation = outcome(
      b.adminStore(admin, "store", {
        state: "activo",
        whatsapp: true,
        reason: "fixture",
      }),
    );
    await snapshot.wait();
    if (adminFirst) {
      snapshot.open();
      assert.equal(await moderation, "ok");
    }
    prepared.open();
    await post.wait();
    if (!adminFirst) {
      snapshot.open();
      assert.equal(await moderation, "ok");
    }
    const row = (
      await observer.query(
        "SELECT auto_private->'subscription' AS s,auto_profile FROM findi.stores",
      )
    ).rows[0];
    const cancel = await outcome(b.refreshSubscription(vendor, true));
    const retry = await outcome(start(b));
    console.log({
      adminFirst,
      dispatch: row.s.dispatchState,
      cancel,
      retry,
      posts,
    });
    assert.equal(row.auto_profile.whatsapp, true);
    assert.equal(row.s.dispatchState, "claimed");
    assert.equal(cancel, "BILLING_PENDING");
    assert.equal(retry, "BILLING_PENDING");
    post.open();
    assert.equal(await pending, "BILLING_UNAVAILABLE");
    assert.equal(await outcome(start(b)), "BILLING_PENDING");
    assert.equal(posts, 1);
    console.log("PASS moderation", adminFirst ? "before claim" : "after claim");
  } finally {
    prepared.open();
    snapshot.open();
    post.open();
    await Promise.all([pending, moderation]);
  }
}
try {
  const ids = await Promise.all(
    pools.map(async (pool) => {
      const r = (
        await pool.query(
          "SELECT pg_backend_pid() pid,inet_server_addr() addr,current_setting('listen_addresses') listen,current_setting('unix_socket_directories') dir,current_setting('transaction_isolation') isolation",
        )
      ).rows[0];
      assert.equal(r.addr, null);
      assert.equal(r.listen, "");
      assert.equal(r.dir, host);
      assert.equal(r.isolation, "read committed");
      return r.pid;
    }),
  );
  assert.equal(new Set(ids).size, 3);
  // Only an empty schema in the private cluster. No project migrations.
  await observer.query(`CREATE SCHEMA findi;
 CREATE TABLE findi.users(id text PRIMARY KEY,account_status text,processing_blocked boolean);
 CREATE TABLE findi.stores(id text PRIMARY KEY,owner_id text,business_type text,auto_status text,auto_private jsonb,auto_profile jsonb,auto_revision integer,auto_verified_at timestamptz,auto_agreement_version text,public_phone text);
 CREATE TABLE findi.auto_audit(actor_id text,action text,resource text,reason text);
 INSERT INTO findi.users VALUES ('vendor','activo',false)`);
  await observer.query(
    "INSERT INTO findi.stores VALUES('store','vendor','desarmaduria','activo','{}','{}',0,now(),$1,NULL)",
    [TERMS_VERSION],
  );
  await run(true);
  await run(false);
} finally {
  await Promise.all(pools.map((p) => p.end()));
}
