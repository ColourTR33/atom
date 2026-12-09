import test from "node:test";
import assert from "node:assert/strict";
import { makeTestPki, opensslAvailable } from "./certs.ts";
import { startService } from "./mtls.ts";
import { makeClient } from "./client.ts";

const skip = opensslAvailable() ? false : "openssl not available";

test("mTLS gateway: valid / certless / foreign / revoked, end-to-end through the gate", { skip }, async () => {
  const pki = makeTestPki();
  const svc = await startService({
    key: pki.server.key, cert: pki.server.cert, ca: pki.caCert,
    revoked: new Set(["device-B"]),
  });
  try {
    const base = { host: "127.0.0.1", port: svc.port, ca: pki.caCert };
    const A = makeClient({ ...base, key: pki.devA.key, cert: pki.devA.cert });

    const created = await A({ kind: "createDraft", draftId: "d1", content: "hi", utc: 1 });
    assert.equal(created.status, 200);
    const vid = created.body.versionId;

    const appr = await A({ kind: "approve", draftId: "d1", versionId: vid, mode: "FinalSubmit", utc: 2 });
    assert.equal(appr.status, 200);

    const eff = await A({ kind: "requestEffect", key: "k1", draftId: "d1", versionId: vid, effect: "send", utc: 3 });
    assert.equal(eff.status, 200);
    assert.equal(eff.body.result, "done");
    assert.equal(svc.service.sink.length, 1);
    assert.equal(svc.service.sink[0].device, "device-A");

    const dup = await A({ kind: "requestEffect", key: "k1", draftId: "d1", versionId: vid, effect: "send", utc: 4 });
    assert.equal(dup.body.result, "already");
    assert.equal(svc.service.sink.length, 1);

    const audit = await A({ kind: "audit" });
    assert.ok(Array.isArray(audit.body.entries));
    assert.ok(audit.body.entries.some(
      (e: { action: string; device: string }) => e.action === "effect" && e.device === "device-A"));

    const noCert = makeClient(base);
    assert.equal((await noCert({ kind: "audit" })).status, 401);

    const foreign = makeClient({ ...base, key: pki.foreign.key, cert: pki.foreign.cert });
    assert.equal((await foreign({ kind: "audit" })).status, 401);

    const B = makeClient({ ...base, key: pki.devB.key, cert: pki.devB.cert });
    assert.equal((await B({ kind: "audit" })).status, 403);
  } finally {
    await svc.close();
    pki.cleanup();
  }
});