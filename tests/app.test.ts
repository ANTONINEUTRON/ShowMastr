import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { LIMITS, makeApp } from "../src/app.ts";
import { Host } from "../src/host.ts";
import { Store } from "../src/store.ts";

const store = new Store(":memory:");
let spoken = 0;
const app = makeApp(store, new Host(() => Promise.reject(new Error("off"))), { speak: async () => { spoken++; return new Uint8Array([1, 2, 3]); }, listen: async () => "wash the car" });
let at = "";
before(async () => { await new Promise<void>((done) => app.listen(0, "127.0.0.1", done)); at = `http://127.0.0.1:${(app.address() as AddressInfo).port}`; });
after(() => { app.close(); app.closeAllConnections(); store.shut(); });

function person() {
  let cookie = "";
  return async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const response = await fetch(at + path, { method: body === undefined ? "GET" : "POST", headers: { ...(cookie && { cookie }), ...(body !== undefined && { "content-type": "application/json" }), ...headers }, ...(body !== undefined && { body: body instanceof Uint8Array ? body as Uint8Array<ArrayBuffer> : JSON.stringify(body) }) });
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return { status: response.status, headers: response.headers, body: response.headers.get("content-type")?.includes("json") ? await response.json() as any : new Uint8Array(await response.arrayBuffer()) };
  };
}

test("a whole show, start to sweater", async () => {
  const go = person();
  let { body } = await go("/api/start", { list: "wash up, nap", day: "2027-01-01" });
  const [first, second] = body.show.rounds; assert.equal(first.task, "wash up");
  await go("/api/play", { round: first.id });
  assert.equal((await go("/api/done", { round: first.id, proof: " " })).status, 400);
  ({ body } = await go("/api/done", { round: first.id, proof: "all clean" })); assert.equal(body.show.rounds[0].status, "done"); assert.equal(body.show.finale, null);
  ({ body } = await go("/api/skip", { round: second.id })); assert.ok(body.show.over); assert.ok(body.show.finale.words); assert.deepEqual(body.dodged, ["nap"]);
  ({ body } = await go("/api/leave", {})); assert.equal(body.show, null); assert.deepEqual(body.dodged, []);
});
test("nobody can see, hear or play somebody else's show", async () => {
  const [mine, theirs] = [person(), person()]; const { body } = await mine("/api/start", { list: "wash up" }); const { sound } = body.show.opening;
  assert.equal((await theirs("/api/show")).body.show, null); assert.equal((await theirs(`/api/say/${sound}`)).status, 404); assert.equal((await theirs("/api/play", { round: body.show.rounds[0].id })).status, 404);
  const before = spoken; assert.deepEqual([...(await mine(`/api/say/${sound}`)).body], [1, 2, 3]); await mine(`/api/say/${sound}`); assert.equal(spoken, before + 1);
});
test("bad requests are turned away", async () => {
  const go = person(); await go("/api/show");
  assert.equal((await go("/api/start", {})).status, 400); assert.equal((await go("/api/start", { list: "x".repeat(1501) })).status, 400);
  assert.equal((await go("/api/start", { list: "nap" }, { "sec-fetch-site": "cross-site" })).status, 403); assert.equal((await go("/api/start", { list: "nap" }, { "content-type": "text/plain" })).status, 415);
  for (const path of ["/api/constructor", "/api/nope"]) assert.equal((await go(path, {})).status, 404);
  for (const path of ["/..%2fpackage.json", "/%2e%2e/src/app.ts", "/data/chip.db", "/%"]) assert.equal((await go(path)).status, 404, path);
  assert.equal((await go("/api/listen", new Uint8Array(9), { "content-type": "text/html" })).status, 415); assert.equal((await go("/api/listen", new Uint8Array(2_000_001), { "content-type": "audio/webm" })).status, 413);
  assert.equal((await go("/api/listen", new Uint8Array(9), { "content-type": "audio/webm;codecs=opus" })).body.heard, "wash the car");
});
test("the page is served with its safety headers", async () => { const { status, headers } = await person()("/"); assert.equal(status, 200); assert.match(headers.get("content-security-policy")!, /default-src 'self'/); });
test("one person gets only so many shows a day", async () => {
  const go = person(); for (let i = 0; i < LIMITS.shows; i++) assert.equal((await go("/api/start", { list: "nap" })).status, 200);
  assert.equal((await go("/api/start", { list: "nap" })).status, 429);
});
