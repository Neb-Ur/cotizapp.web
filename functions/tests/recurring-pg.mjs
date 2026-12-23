// Run only via sh functions/tests/recurring-pg.sh on macOS.
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import net from "node:net";
import http from "node:http";
import { readdir } from "node:fs/promises";
const sock = process.argv[2];
assert.match(sock, /^\/private\/tmp\/trovio-pg\.[a-zA-Z0-9]{8}\/socket$/);
assert.equal(process.cwd(), sock.replace(/socket$/, "functions"));
const socketPath = sock + "/webhook";
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const opts = Array.isArray(args[0]) ? args[0][0] : args[0];
  const path = typeof opts === "string" ? opts : opts?.path;
  assert([sock + "/.s.PGSQL.58473", socketPath].includes(path));
  return connect.apply(this, args);
};
const { default: pg } = await import("pg");
const { AutoService } = await import("./lib/automotive/service.js");
const { MercadoPagoBilling, currentSellerPlan } =
  await import("./lib/automotive/billing.js");
const { createAutoApp } = await import("./lib/automotive/http.js");
const { dispatchOutbox } = await import("./lib/automotive/outbox.js");
const { TERMS_VERSION } = await import("./lib/automotive/domain.js");
const { applySchemaMigrations, HISTORICAL_MIGRATIONS } =
  await import("./scripts/lib/schema-migrations.mjs");
const pools = Array.from(
  { length: 3 },
  () =>
    new pg.Pool({
      host: sock,
      port: 58473,
      user: "fixture",
      database: "postgres",
      max: 1,
      idleTimeoutMillis: 0,
      statement_timeout: 8000,
      connectionTimeoutMillis: 10000,
    }),
);
const [observer, left, right] = pools;
const sql = (q, args) => observer.query(q, args);
async function setup() {
  const ids = await Promise.all(
    pools.map(async (p) => {
      const {
        rows: [r],
      } = await p.query(
        "SELECT pg_backend_pid() pid,inet_server_addr() addr,current_setting('listen_addresses') listen,current_setting('unix_socket_directories') dir,current_setting('transaction_isolation') isolation",
      );
      assert.equal(r.addr, null);
      assert.equal(r.listen, "");
      assert.equal(r.dir, sock);
      assert.equal(r.isolation, "read committed");
      return r.pid;
    }),
  );
  assert.equal(new Set(ids).size, 3);
  console.log("Unix only, read committed, backend PIDs", ids);
  const c = await observer.connect();
  try {
    const migrations = [
      ...HISTORICAL_MIGRATIONS,
      ...(await readdir("../sql/findi"))
        .filter((x) => /^(02[5-9]|03[0-9]|04[0123])-/.test(x))
        .sort(),
    ];
    assert.equal(migrations.length, 42);
    await applySchemaMigrations(c, { migrations });
    assert.equal(
      (await applySchemaMigrations(c, { migrations })).skipped.length,
      42,
    );
    console.log("42 migration checksums verified");
  } finally {
    c.release();
  }
  return ids.slice(1);
}
const actor = { uid: "vendor", email: "vendor@example.test", verified: true };
const start = (s) => s.startSubscription(actor, "crecimiento");
const refresh = (s) => s.refreshSubscription(actor);
const cancel = (s) => s.refreshSubscription(actor, true);
const outcome = (promise) =>
  promise.then(
    () => "ok",
    (e) => {
      if (!e.code) throw e;
      return e.code;
    },
  );
async function read() {
  const {
    rows: [row],
  } = await sql(
    "SELECT auto_private->'subscription' AS s,coalesce((auto_private->'subscription'->>'paidUntil')::timestamptz>now(),false) AS paid FROM findi.stores WHERE id='store'",
  );
  const s = row.s;
  assert.equal(currentSellerPlan(s).id, row.paid ? "crecimiento" : "gratis");
  return s;
}
function gate() {
  const hit = Promise.withResolvers(),
    release = Promise.withResolvers();
  const timer = setTimeout(() => {
    hit.reject(Error("barrier timeout"));
    release.resolve();
  }, 5000);
  return {
    entered: hit.promise,
    open() {
      clearTimeout(timer);
      release.resolve();
    },
    async hold() {
      hit.resolve();
      await release.promise;
    },
  };
}
async function fixture() {
  await sql("DELETE FROM findi.auto_outbox");
  await sql("DELETE FROM findi.auto_audit");
  await sql(
    "UPDATE findi.stores SET auto_private='{}' WHERE id IN ('store','other')",
  );
  const state = {
    posts: 0,
    puts: 0,
    visible: true,
    payment: "approved",
    gates: new Map(),
  };
  const service = (pool, label) => {
    const s = new AutoService(pool);
    s.billing = new MercadoPagoBilling(
      "fixture",
      async (url, { method, body }) => {
        const path = new URL(url).pathname;
        const r = state.remote;
        const reply = async (key, value) => {
          const response = Response.json(value);
          const barrier = state.gates.get(label + key);
          if (barrier) {
            state.gates.delete(label + key);
            await barrier.hold();
          }
          return response;
        };
        const cycle = {
          currency_id: "CLP",
          transaction_amount: 9990,
          frequency: 1,
          frequency_type: "months",
        };
        if (path === "/preapproval_plan/template")
          return reply("template", {
            id: "template",
            collector_id: 123,
            application_id: 456,
            status: "active",
            auto_recurring: cycle,
            back_url: "https://trovio.cl/mi-negocio?billing=return",
          });
        if (method === "POST" && path === "/preapproval") {
          state.posts++;
          const b = JSON.parse(body);
          state.remote = {
            id: "sub",
            status: b.status,
            card_id: b.card_token_id ? "synthetic" : null,
            summarized: { charged_quantity: 0 },
            preapproval_plan_id: b.preapproval_plan_id,
            application_id: 456,
            collector_id: 123,
            auto_recurring: b.auto_recurring ?? cycle,
            external_reference: b.external_reference,
            init_point:
              "https://www.mercadopago.cl/subscriptions/checkout?preapproval_id=sub",
          };
          const response = await reply("post", state.remote);
          if (state.timeout) throw Error("accepted but response lost");
          return response;
        }
        if (path === "/preapproval/search")
          return reply("search", { results: state.visible ? [r] : [] });
        if (path === "/preapproval/sub") {
          if (method === "PUT") {
            state.puts++;
            r.status = "cancelled";
            return reply("cancel", r);
          }
          return reply("get", r);
        }
        const amount = { currency_id: "CLP", transaction_amount: 9990 };
        if (path === "/authorized_payments/search")
          return reply("list", {
            results: [
              {
                ...amount,
                id: 91,
                status: "processed",
                preapproval_id: "sub",
                debit_date: state.date,
                payment: { id: 17, status: "approved" },
              },
            ],
            paging: { total: 1 },
          });
        if (path === "/v1/payments/17")
          return reply("payment", {
            ...amount,
            id: 17,
            collector_id: 123,
            live_mode: true,
            external_reference: r.external_reference,
            date_approved: state.date,
            transaction_amount_refunded: 0,
            status: state.payment,
          });
        state.unexpected = true;
        throw Error("unexpected provider request");
      },
      { mode: "hosted", collector: "123", application: "456" },
    );
    return s;
  };
  const a = service(left, "a"),
    b = service(right, "b");
  return {
    a,
    b,
    state,
    async init() {
      await start(a);
      state.remote.status = "authorized";
      state.remote.card_id = "synthetic";
      state.remote.summarized.charged_quantity = 1;
      state.date = new Date(Date.now() - 60000).toISOString();
    },
    async pause(key, work, other) {
      const g = gate();
      state.gates.set(key, g);
      const pending = outcome(work());
      try {
        await g.entered;
        await other();
      } finally {
        g.open();
        await pending;
      }
      return pending;
    },
  };
}
// Hold both writers at the database until pg_stat_activity confirms both waits.
async function contend(lock, work) {
  await sql("BEGIN");
  let tasks;
  try {
    await sql(lock);
    tasks = work();
    const end = Date.now() + 4000;
    for (;;) {
      await sql("SELECT pg_stat_clear_snapshot()");
      const { rows } = await sql(
        "SELECT pid FROM pg_stat_activity WHERE pid=ANY($1::int[]) AND wait_event_type='Lock'",
        [workers],
      );
      if (rows.length === 2) break;
      if (Date.now() > end) throw Error("two SQL waits required");
    }
  } finally {
    await sql("ROLLBACK");
  }
  return tasks;
}
const cases = [];
function test(name, check) {
  cases.push([name, check]);
}
test("double checkout under row lock", async ({ a, b, state }) => {
  const g = gate();
  state.gates.set("apost", g);
  state.gates.set("bpost", g);
  const tasks = await contend(
    "SELECT id FROM findi.stores WHERE id='store' FOR UPDATE",
    () => [outcome(start(a)), outcome(start(b))],
  );
  try {
    await g.entered;
    assert.equal(await Promise.race(tasks), "BILLING_PENDING");
    assert.equal((await read()).status, "creating");
  } finally {
    g.open();
  }
  assert.deepEqual((await Promise.all(tasks)).sort(), [
    "BILLING_PENDING",
    "ok",
  ]);
  assert.equal((await read()).status, "pending");
});
test("lost POST, delayed visibility, recovery", async ({
  a,
  b,
  state,
  pause,
}) => {
  state.timeout = true;
  state.visible = false;
  const result = await pause(
    "apost",
    () => start(a),
    async () => {
      assert.equal(await outcome(start(b)), "BILLING_PENDING");
      await refresh(b);
      assert.equal((await read()).status, "creating");
    },
  );
  assert.equal(result, "BILLING_UNAVAILABLE");
  assert.equal(await outcome(start(b)), "BILLING_PENDING");
  state.visible = true;
  await refresh(b);
  const s = await read();
  assert.equal(s.remoteId, "sub");
  assert.equal(s.status, "pending");
});
test("payment commits before cancellation", async ({
  a,
  b,
  state,
  init,
  pause,
}) => {
  await init();
  assert.equal(
    await pause(
      "acancel",
      () => cancel(a),
      () => refresh(b),
    ),
    "ok",
  );
  const s = await read();
  assert.equal(state.puts, 1);
  assert.equal(s.status, "cancelled");
  assert(s.paidUntil);
  assert.equal(s.periods[17].state, "approved");
});
for (const scheduled of [true, false])
  test(
    "cancel commits before first payment + " +
      (scheduled ? "scheduler" : "explicit refresh"),
    async ({ a, b, state, init, pause }) => {
      await init();
      const result = await pause(
        "apayment",
        () => refresh(a),
        () => cancel(b),
      );
      assert(["ok", "BILLING_CHANGED"].includes(result));
      assert.equal(state.puts, 1);
      const immediate = await read();
      console.log(
        "  immediate",
        result,
        immediate.status,
        currentSellerPlan(immediate).id,
        immediate.settlementPending,
      );
      assert.equal(immediate.status, "cancelled");
      if (result === "BILLING_CHANGED") {
        assert(!immediate.paidUntil);
        assert(immediate.settlementPending);
      }
      if (scheduled) await b.syncSubscriptions();
      else await refresh(b);
      const s = await read();
      assert.equal(s.status, "cancelled");
      assert(s.paidUntil);
      assert.equal(s.periods[17].state, "approved");
    },
  );
for (const stale of ["approved", "charged_back"])
  test(
    "late " + stale + " reconciliation",
    async ({ a, b, state, init, pause }) => {
      await init();
      state.payment = stale;
      const result = await pause(
        "apayment",
        () => refresh(a),
        async () => {
          state.payment = stale === "approved" ? "charged_back" : "approved";
          await refresh(b);
        },
      );
      const before = await read();
      console.log(
        "  stale result",
        result,
        "committed",
        before.periods[17].state,
      );
      assert(["ok", "BILLING_CHANGED"].includes(result));
      if (stale === "approved") assert(!before.paidUntil);
      if (result === "BILLING_CHANGED") {
        assert.equal(before.periods[17].state, state.payment);
        assert.equal(!!before.paidUntil, state.payment === "approved");
      }
      state.payment = "charged_back";
      await b.syncSubscriptions();
      const s = await read();
      assert.equal(s.periods[17].state, "charged_back");
      assert(!s.paidUntil);
    },
  );
const secret = randomUUID();
function send(type, id, rid, ts) {
  const mac = createHmac("sha256", secret)
    .update("id:" + id + ";request-id:" + rid + ";ts:" + ts + ";")
    .digest("hex");
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        socketPath,
        agent: false,
        method: "POST",
        path: "/api/auto/billing/webhook?type=" + type + "&data.id=" + id,
        headers: {
          "content-type": "application/json",
          "x-request-id": rid,
          "x-signature": "ts=" + ts + ", v1=" + mac,
        },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      },
    );
    req.on("error", reject);
    req.end(JSON.stringify({ type, data: { id } }));
  });
}
test("signed duplicate HTTP + reversed delivery order", async ({
  a,
  b,
  state,
  init,
  pause,
}) => {
  await init();
  const api = createAutoApp(
    a,
    async () => {
      throw Error("unexpected auth");
    },
    undefined,
    secret,
  );
  // Each request uses a different real database session.
  let i = 0;
  const apps = [
    api,
    createAutoApp(
      b,
      async () => {
        throw Error("unexpected auth");
      },
      undefined,
      secret,
    ),
  ];
  const server = http.createServer((req, res) => apps[i++ % 2](req, res));
  await new Promise((resolve) => server.listen(socketPath, resolve));
  try {
    const now = Date.now();
    const duplicate = () => send("payment", "17", "new", now);
    const tasks = await contend(
      "LOCK TABLE findi.auto_outbox IN SHARE MODE",
      () => [duplicate(), duplicate()],
    );
    assert.deepEqual(await Promise.all(tasks), [200, 200]);
    const queue = async () =>
      (
        await sql(
          "SELECT state,attempts FROM findi.auto_outbox WHERE payload->>'kind'='billing'",
        )
      ).rows;
    assert.equal((await queue()).length, 1);
    state.payment = "charged_back";
    await pause(
      "apayment",
      () => dispatchOutbox(a),
      async () => {
        assert.equal((await dispatchOutbox(b)).sent, 0);
      },
    );
    assert.equal((await read()).periods[17].state, "charged_back");
    state.payment = "approved";
    assert.equal(
      await send("subscription_preapproval", "sub", "old", now - 60000),
      200,
    );
    assert.equal((await dispatchOutbox(b)).sent, 1);
    assert.equal(await duplicate(), 200);
    assert.deepEqual(
      await queue(),
      Array(2).fill({ state: "enviado", attempts: 1 }),
    );
    const s = await read();
    assert.equal(s.periods[17].state, "charged_back");
    assert(!s.paidUntil);
    assert.equal(s.deliveries.length, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
test("two stores, one synthetic token", async ({ a, b, state }) => {
  const token = randomUUID();
  for (const s of [a, b])
    Object.assign(s.billing.config, {
      mode: "card",
      templates: { crecimiento: "template" },
      publicKey: "synthetic",
    });
  const tasks = await contend(
    "LOCK TABLE findi.auto_outbox IN SHARE MODE",
    () => [
      outcome(a.startSubscription(actor, "crecimiento", { token })),
      outcome(
        b.startSubscription(
          { ...actor, uid: "other", email: "other@example.test" },
          "crecimiento",
          { token },
        ),
      ),
    ],
  );
  assert.deepEqual((await Promise.all(tasks)).sort(), [
    "BILLING_TOKEN_USED",
    "ok",
  ]);
  const { rows } = await sql(
    "SELECT id,auto_private->'subscription' s FROM findi.stores WHERE auto_private ? 'subscription'",
  );
  assert.equal(rows.length, 1);
  state.winner = rows[0].s;
  assert.equal(state.winner.status, "authorized");
  assert.equal(
    (
      await sql(
        "SELECT id FROM findi.auto_outbox WHERE payload->>'kind'='card-used'",
      )
    ).rowCount,
    1,
  );
  assert(!JSON.stringify(rows).includes(token));
});
for (const adminFirst of [true, false])
  test(
    "admin recovery vs webhook, first " + (adminFirst ? "admin" : "event"),
    async ({ a, b, state, pause }) => {
      state.timeout = true;
      assert.equal(await outcome(start(a)), "BILLING_UNAVAILABLE");
      state.remote.status = "authorized";
      state.remote.card_id = "synthetic";
      state.remote.summarized.charged_quantity = 1;
      state.date = new Date(Date.now() - 60000).toISOString();
      const server = http.createServer(
        createAutoApp(
          b,
          async () => {
            throw Error("unexpected auth");
          },
          undefined,
          secret,
        ),
      );
      await new Promise((resolve) => server.listen(socketPath, resolve));
      try {
        assert.equal(
          await send(
            "subscription_preapproval",
            "sub",
            randomUUID(),
            Date.now(),
          ),
          200,
        );
      } finally {
        await new Promise((resolve) => server.close(resolve));
      }
      const recover = () =>
        a.reconcileBilling(
          {
            uid: "operator",
            verified: true,
            admin: true,
            secondFactor: "totp",
          },
          "store",
          "sub",
        );
      const event = () => dispatchOutbox(b);
      let result;
      if (adminFirst) {
        await pause(
          "bpayment",
          async () => {
            result = await event();
          },
          recover,
        );
        assert.equal(result.failed, 1);
      } else {
        result = await pause("apayment", recover, async () => {
          assert.equal((await event()).sent, 1);
        });
        assert.equal(result, "BILLING_CHANGED");
      }
      const immediate = await read();
      assert.equal(immediate.periods[17].state, "approved");
      assert(immediate.paidUntil);
      const job = async () =>
        (
          await sql(
            "SELECT state,attempts FROM findi.auto_outbox WHERE payload->>'kind'='billing'",
          )
        ).rows[0];
      console.log(
        "  immediate",
        adminFirst ? "event conflict" : result,
        currentSellerPlan(immediate).id,
        await job(),
      );
      assert.equal(
        (
          await sql(
            "SELECT * FROM findi.auto_audit WHERE action='billing_recovery'",
          )
        ).rowCount,
        adminFirst ? 1 : 0,
      );
      if (adminFirst) {
        assert.equal((await job()).state, "fallido");
        await sql(
          "UPDATE findi.auto_outbox SET available_at=now() WHERE state='fallido'",
        );
        assert.equal((await event()).sent, 1);
      }
      assert.deepEqual(await job(), {
        state: "enviado",
        attempts: adminFirst ? 2 : 1,
      });
      const final = await read();
      assert.equal(final.deliveries.length, 1);
      assert.equal(final.paidUntil, immediate.paidUntil);
      assert.equal(Object.keys(final.periods).length, 1);
    },
  );
let workers;
try {
  workers = await setup();
  await sql(
    "INSERT INTO findi.users(id,role,name,email,auto_terms_version,auto_terms_at) VALUES('vendor','comprador','fixture',$1,$2,now())",
    [actor.email, TERMS_VERSION],
  );
  await sql(
    "INSERT INTO findi.stores(id,owner_id,business_name,business_type,commune,public_phone,auto_status,auto_verified_at,auto_agreement_version) VALUES('store','vendor','Fixture','desarmaduria','Santiago','56912345678','activo',now(),$1)",
    [TERMS_VERSION],
  );
  await sql(
    "INSERT INTO findi.users(id,role,name,email,auto_terms_version,auto_terms_at) VALUES('other','comprador','other','other@example.test',$1,now()),('operator','admin','operator','operator@example.test',$1,now())",
    [TERMS_VERSION],
  );
  await sql(
    "INSERT INTO findi.stores(id,owner_id,business_name,business_type,commune,public_phone,auto_status,auto_verified_at,auto_agreement_version) VALUES('other','other','other','desarmaduria','Santiago','56912345679','activo',now(),$1)",
    [TERMS_VERSION],
  );
  await sql(`UPDATE findi.stores SET auto_profile=auto_profile || '{"verificationMethod":"video"}'::jsonb WHERE id IN ('store','other')`);
  await sql(`INSERT INTO findi.store_reviews(id,store_id,method,code_hash,expires_at,status,reviewed_at,reviewed_by,used_at)
    SELECT gen_random_uuid(),id,'video',id,now(),'verificado',auto_verified_at,'operator',auto_verified_at
    FROM findi.stores WHERE id IN ('store','other')`);
  const {branches} = await import("./lib/automotive/branches.js");
  const sellers=[left,right].map(pool=>new AutoService(pool));
  await sql(`UPDATE findi.stores SET auto_private='{"subscription":{"planId":"business","paidUntil":"2099-01-01"}}' WHERE id='store'`);
  const add=(service,name)=>branches(service,actor,"create",{storeId:"store",name,city:"Santiago",commune:"Santiago",phone:"56912345678"});
  for(const name of ["Uno","Dos","Tres"])await add(sellers[0],name);
  const attempts=await Promise.allSettled(sellers.map((service,i)=>add(service,"Sede "+i)));
  assert.equal(attempts.filter(r=>r.status==="fulfilled").length,1);
  assert.equal(attempts.find(r=>r.status==="rejected").reason.code,"BRANCH_LIMIT");
  const branchId=attempts.find(r=>r.status==="fulfilled").value.id;
  const {id:partId}=await branches(sellers[0],actor,"piece",{storeId:"store",branchId,piece:{name:"Alternador",stock:1,price:55000,condition:"nuevo",vehicle:{make:"Toyota",model:"Yaris",year:2014}}});
  const sales=await Promise.allSettled(sellers.map(service=>branches(service,actor,"movement",{storeId:"store",partId,branchId,requestId:crypto.randomUUID(),reason:"venta",delta:-1,revision:1})));
  assert.equal(sales.find(r=>r.status==="fulfilled").value.balance,0);
  assert.equal(sales.find(r=>r.status==="rejected").reason.code,"BRANCH_CONFLICT");
  assert.equal((await sql("SELECT count(*)::int n FROM findi.auto_movements WHERE part_id=$1",[partId])).rows[0].n,1);
  console.log("PASS concurrent fifth branch and last sale across PostgreSQL sessions");
  await sql("DELETE FROM findi.auto_parts WHERE id=$1",[partId]);
  await sql("DELETE FROM findi.auto_branches WHERE store_id='store' AND NOT is_primary");
  await sql("BEGIN");
  await sql(`INSERT INTO findi.auto_parts(id,store_id,name,system,price,stock,condition,availability,vehicle_make,vehicle_model,vehicle_year)
    SELECT gen_random_uuid(),'store','Alternador','Iluminación',n,1,'buen_estado','disponible','Toyota','Yaris',2014 FROM generate_series(1,10000)n;
    ANALYZE findi.auto_parts; ANALYZE findi.auto_part_offers;`);
  for(const count of [1,5]){
    if(count===5)await sql(`INSERT INTO findi.auto_branches(store_id,name,slug,commune) SELECT 'store','Local',n::text,'Santiago' FROM generate_series(1,4)n;
    INSERT INTO findi.auto_part_offers(store_id,part_id,branch_id,stock,availability,state,confirmed_at)
    SELECT p.store_id,p.id,b.id,1,'disponible','publicado',now() FROM findi.auto_parts p JOIN findi.auto_branches b ON b.store_id=p.store_id WHERE NOT b.is_primary;
    ANALYZE findi.auto_part_offers;`);
    const q=new AutoService(observer).partSelect()+" AND loc.locations IS NOT NULL ORDER BY loc.price,p.id LIMIT 25";
    const plan=(await sql("EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) "+q)).rows[0]['QUERY PLAN'][0];
    const rows=(await sql(q)).rows;
    assert.equal(rows.length,25);
    assert.ok(rows.every(p=>p.locations.length===count));
    const sortSizes=[];
    function visit(node){if(node['Sort Space Type']==='Memory')sortSizes.push(node['Sort Space Used']);for(const child of node.Plans||[])visit(child)}
    visit(plan.Plan);
    console.log("Catalog 10k",count,"branches",plan['Execution Time'],'ms',plan.Plan['Shared Hit Blocks'],'hits',Buffer.byteLength(JSON.stringify(rows)),'bytes for 25 rows',Math.max(0,...sortSizes),'kB largest sort');
  }
  await sql("ROLLBACK");
  await sql("BEGIN");
  await sql(`INSERT INTO findi.users(id,role,name,email,auto_terms_version,auto_terms_at)
    SELECT 'shop'||i,'comprador','shop'||i,'shop'||i||'@example.test',$1,now() FROM generate_series(1,20) i`,[TERMS_VERSION]);
  await sql(`INSERT INTO findi.stores(id,owner_id,business_name,business_type,commune,public_phone,auto_status,auto_verified_at,auto_agreement_version,auto_profile,auto_private)
    SELECT 'shop'||i,'shop'||i,'shop'||i,'desarmaduria','Santiago','56912345678','activo',now(),$1,
      '{"verificationMethod":"video"}','{"subscription":{"planId":"business","paidUntil":"2099-01-01"}}'
    FROM generate_series(1,20) i`,[TERMS_VERSION]);
  await sql(`INSERT INTO findi.store_reviews(id,store_id,method,code_hash,expires_at,status,reviewed_at,reviewed_by,used_at)
    SELECT gen_random_uuid(),id,'video',id,now(),'verificado',auto_verified_at,'operator',auto_verified_at
    FROM findi.stores WHERE id LIKE 'shop%';
    INSERT INTO findi.auto_parts(id,store_id,name,system,price,stock,condition,availability,vehicle_make,vehicle_model,vehicle_year,featured_at)
    SELECT gen_random_uuid(),'shop'||i,'Motor','Motor',n,1,'buen_estado','disponible','Chevrolet','Sail',2014,
      CASE WHEN n<=40 THEN now() END
    FROM generate_series(1,20)i CROSS JOIN LATERAL generate_series(1,CASE WHEN i=1 THEN 5000 ELSE 100 END)n;
    ANALYZE findi.auto_parts; ANALYZE findi.auto_part_offers;`);
  const catalog=new AutoService(observer);
  const opts={q:"Motor Chevrolet Sail", rotation:(Date.now()-1000)+"-ab"};
  const first=await catalog.catalog(opts,{exclude:""});
  assert.equal(new Set(first.items.slice(0,20).map(p=>p.store.id)).size,20);
  assert.equal(first.items.filter(p=>p.sponsored).length,4);
  const next=await catalog.catalog({...opts,page:2});
  assert.equal(new Set([...first.items,...next.items].map(p=>p.id)).size,48);
  assert.deepEqual((await catalog.catalog(opts)).items,first.items);
  const showcase=await catalog.catalog({...opts,showcase:"1"});
  assert.equal(new Set(showcase.items.map(p=>p.store.id)).size,4);
  assert.equal((await sql("SELECT sum(appearances)::int n FROM findi.auto_branch_daily")).rows[0].n,24);
  console.log("PASS 20 paid sellers, 6900 parts, sponsored slots, anonymous metrics and stable pagination");
  await sql("ROLLBACK");
  await sql("UPDATE findi.stores SET auto_private='{}' WHERE id='store'");
  for (const [name, check] of cases) {
    const f = await fixture();
    let failure;
    try {
      await check(f);
    } catch (e) {
      failure = e;
    }
    const s = f.state.winner ?? (await read());
    if (
      f.state.posts !== 1 ||
      f.state.unexpected ||
      !s ||
      s.reference !== f.state.remote?.external_reference
    )
      failure = Error("provider or reference mismatch");
    console.log(
      failure
        ? "FAIL"
        : /late |cancel commits|first admin/.test(name)
          ? "CONVERGED after retry"
          : "PASS",
      name,
      "POST",
      f.state.posts,
      s?.status,
      s?.periods?.[17]?.state ?? "-",
      currentSellerPlan(s).id,
      "v",
      s?.version,
    );
    if (failure) {
      process.exitCode = 1;
      console.log(
        failure.code || failure.name,
        failure.stack.split("\n").find((x) => x.includes("recurring-pg.mjs:")),
      );
    }
  }
} finally {
  await Promise.all(pools.map((p) => p.end()));
}
