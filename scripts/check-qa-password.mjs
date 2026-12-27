// Run with a Firebase CLI session. Only the disposable QA user is mutated.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import {
  cloudAuth,
  cloudRequest,
} from "../functions/scripts/lib/sql-cloud.mjs";

const qa = "trovio-qa-d71c8";
const sdk = JSON.parse(
  readFileSync(homedir() + "/.config/trovio-qa/firebase.json"),
);
assert.equal(sdk.projectId, qa);
assert.equal(sdk.appId, "1:434991386111:web:a03f5d42c1419c4ad96bca");
process.env.TROVIO_LOCAL_DEPLOY = "1";
const auth = await cloudAuth();
const root = "https://identitytoolkit.googleapis.com/v1/";
const projectCall = (action, data) =>
  cloudRequest(
    auth,
    root + "projects/" + qa + "/accounts:" + action,
    "POST",
    data,
  );
async function request(action, data) {
  const res = await fetch(root + "accounts:" + action + "?key=" + sdk.apiKey, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const body = await res.json();
  if (!res.ok)
    throw new Error(body.error?.message?.split(" ")[0] || "QA_AUTH_ERROR");
  return body;
}
async function check() {
  const email = "qa-reset-" + randomUUID() + "@example.test";
  const password = () => randomBytes(24).toString("hex");
  const previous = password(),
    next = password();
  const live = await cloudRequest(
    auth,
    "https://firebase.googleapis.com/v1beta1/projects/" +
      qa +
      "/webApps/" +
      sdk.appId +
      "/config",
  );
  assert.ok(live.projectId === qa && live.apiKey && live.apiKey === sdk.apiKey);
  const { localId } = await request("signUp", {
    returnSecureToken: true,
    email,
    password: previous,
  });
  assert.ok(localId);
  try {
    const { oobLink } = await projectCall("sendOobCode", {
      requestType: "PASSWORD_RESET",
      email,
      returnOobLink: true,
    });
    const action = new URL(oobLink);
    assert.ok(action.searchParams.get("apiKey") === sdk.apiKey);
    const oobCode = action.searchParams.get("oobCode");
    assert.ok(oobCode);
    const changed = await request("resetPassword", {
      oobCode,
      newPassword: next,
    });
    assert.equal(changed.email, email);
    const login = (password) =>
      request("signInWithPassword", {
        email,
        password,
        returnSecureToken: true,
      });
    assert.equal((await login(next)).localId, localId);
    await assert.rejects(
      login(previous),
      /INVALID_PASSWORD|INVALID_LOGIN_CREDENTIALS/,
    );
    await assert.rejects(
      request("resetPassword", { oobCode, newPassword: password() }),
      /INVALID_OOB_CODE|EXPIRED_OOB_CODE/,
    );
  } finally {
    await projectCall("delete", { localId });
  }
  console.log(
    "QA password recovery OK. Old password and reused link rejected. Temporary user removed.",
  );
}
check().catch((e) => {
  console.error(
    "QA password check failed",
    e.response?.status || e.code || e.message.slice(0, 60),
  );
  process.exitCode = 1;
});
