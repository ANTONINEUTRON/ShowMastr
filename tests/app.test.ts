import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { LIMITS, makeApp } from "../src/app.ts";
import { Host } from "../src/host.ts";
import { Store } from "../src/store.ts";
import { type viewFor } from "../src/studio.ts";

type View = ReturnType<typeof viewFor>;
const store = new Store(":memory:");
const app = makeApp({ store, pace: 0.02, host: new Host(() => Promise.reject(new Error("off"))), voice: { speak: async () => new Uint8Array(6000), listen: async () => "you leave it on the bus" } });
let at = "";
before(async () => { await new Promise<void>((done) => app.listen(0, "127.0.0.1", done)); at = `http://127.0.0.1:${(app.address() as AddressInfo).port}`; });
after(() => { app.close(); app.closeAllConnections(); store.shut(); });

function person() {
  let cookie = "";
  const views: View[] = [];
  const signals: unknown[] = [];
  let line = new AbortController();
  const go = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const raw = body instanceof Uint8Array;
    const response = await fetch(at + path, { method: body === undefined ? "GET" : "POST", headers: { ...(cookie && { cookie }), ...(body !== undefined && { "content-type": "application/json" }), ...headers }, ...(body !== undefined && { body: raw ? body as Uint8Array<ArrayBuffer> : JSON.stringify(body) }) });
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return { status: response.status, headers: response.headers, body: response.headers.get("content-type")?.includes("json") ? await response.json() as any : (await response.arrayBuffer()).byteLength };
  };
  const watch = async (code: string, on: (view: View) => void = () => {}) => {
    line = new AbortController();
    const response = await fetch(`${at}/api/live/${code}`, { headers: { cookie }, signal: line.signal });
    if (!response.ok) return response.status;
    void (async () => { let rest = ""; for await (const part of response.body!.pipeThrough(new TextDecoderStream())) { rest += part; const all = rest.split("\n\n"); rest = all.pop()!; for (const one of all) { const [what, data] = one.split("\n"); if (!data) continue; const body = JSON.parse(data.slice(6)); if (what === "event: show") { views.push(body); on(body); } else signals.push(body); } } })().catch(() => {});
    return 200;
  };
  const until = async (right: (view: View) => boolean, limit = 8000) => { const began = Date.now(); while (!views.some(right)) { if (Date.now() - began > limit) assert.fail(`waited too long, last was ${views.at(-1)?.phase}`); await new Promise((done) => setTimeout(done, 10)); } return views.find(right)!; };
  return { go, watch, until, views, signals, leave: () => line.abort() };
}
const about = { name: "Ada", game: "mix", rounds: 3, idea: "Lagos food", colour: "#ff8c00", agreed: true };
/** Waits for the plan and approves it. */
const approve = async (who: ReturnType<typeof person>, code: string) => { while (store.room(code)!.phase === "planning") await new Promise((done) => setTimeout(done, 5)); assert.equal((await who.go(`/api/approve/${code}`, { title: "Jollof Wars" })).status, 200); };
async function studio(more = {}) { const [ada, tobi] = [person(), person()]; const { body: { code } } = await ada.go("/api/open", { ...about, ...more }); await approve(ada, code); await tobi.go(`/api/join/${code}`, { name: "Tobi", agreed: true }); return { ada, tobi, code: code as string }; }

for (const [game, rounds, kinds] of [["mix", 4, ["badly", "dare", "clues", "sell"] as string[]], ["closest", 1, ["closest"] as string[]], ["quiz", 2, ["quiz"] as string[]]] as const) test(`two friends play a whole show (${game}), and secrets stay secret until they're out`, async () => {
  const { ada, tobi, code } = await studio({ game, rounds });
  /** Plays whatever is on screen. Tobi always knows the answer because this test peeks at the database. */
  const play = (who: ReturnType<typeof person>, knows: boolean) => { const did = new Set<string>(); return (view: View) => {
    const { step, me, phase } = view; if (!step || phase !== "act" || did.has(step.id)) return; did.add(step.id); const real = store.room(code)!.steps[Number(step.id)]!;
    if (step.kind === "quiz") void who.go(`/api/pick/${code}`, { option: knows ? real.question!.correct : (real.question!.correct + 1) % 4 });
    else if (step.kind === "dare") void who.go(`/api/photo/${code}`, new Uint8Array([0xff, 0xd8, 1]), { "content-type": "image/jpeg" });
    else if (step.kind === "closest") void who.go(`/api/number/${code}`, { words: String(real.figure!.answer + (knows ? 0 : 7)) });
    else if (step.kind === "clues") void who.go(`/api/guess/${code}`, { words: knows ? real.mystery!.thing : "a haunted sock" });
    else if (step.kind === "sell") { if (step.by === me) void who.go(`/api/hear/${code}`, new Uint8Array(knows ? 9 : 0), { "content-type": "audio/webm" }); }
    else if (step.by === me) void who.go(`/api/hear/${code}`, new Uint8Array(9), { "content-type": "audio/webm" });
    else void who.go(`/api/guess/${code}`, { words: knows ? real.secret!.thing : "a haunted sock" });
  }; };
  await ada.watch(code, play(ada, false)); await tobi.watch(code, play(tobi, true));
  assert.equal((await tobi.go(`/api/start/${code}`, {})).status, 403);
  await ada.go(`/api/start/${code}`, {}); const end = await ada.until(({ phase }) => phase === "over"); await tobi.until(({ phase }) => phase === "over");
  assert.deepEqual(end.winners, [1]); assert.ok(end.players[1]!.points > end.players[0]!.points); for (const { wins } of end.players) assert.ok(wins.every((one) => one !== null)); assert.ok(end.pack!.caption && end.pack!.best < store.room(code)!.steps.length); assert.equal(end.outline!.title, "Jollof Wars");
  for (const who of [ada, tobi]) for (const { step, phase, me } of who.views) if (step && phase !== "reveal") { assert.equal(step.question?.correct ?? null, null); if (step.by !== me) assert.equal(step.secret, null); }
  for (const { step, phase, me } of ada.views) if (step && phase === "act") { if (step.clues) assert.ok(step.clues.length < 5); assert.ok(!step.numbers.some((one, i) => typeof one === "number" && i !== me)); }
  assert.deepEqual([...new Set(ada.views.flatMap(({ step }) => step?.kind ?? []))], kinds);
  if (kinds.includes("badly")) assert.ok(ada.views.some(({ step, phase }) => phase === "act" && step?.secret)); assert.ok(ada.views.filter(({ line }) => line).every(({ line }) => line!.sound));
  const { body } = await ada.go("/api/me"); assert.equal(body.past[0].with, "Tobi"); assert.equal(body.past[0].won, false); assert.equal(body.past[0].title, "Jollof Wars"); assert.equal((await tobi.go("/api/me")).body.past.length, 0); await ada.go("/api/forget", {}); assert.equal((await ada.go("/api/me")).body.past.length, 0);
  ada.leave(); tobi.leave();
});
test("somebody alone can play the host, and doing nothing still reaches the end", async () => {
  const ada = person(); const { body: { code } } = await ada.go("/api/open", { ...about, rounds: 3 }); await approve(ada, code); await ada.watch(code);
  assert.equal((await ada.go(`/api/start/${code}`, {})).status, 409); assert.equal((await ada.go(`/api/start/${code}`, { alone: true })).status, 200);
  const end = await ada.until(({ phase }) => phase === "over"); assert.equal(end.players[1]!.name, "The Host"); assert.equal(end.players[0]!.points, 0);
  assert.equal((await ada.go(`/api/start/${code}`, {})).status, 200); await ada.until(({ phase }) => phase === "writing"); ada.leave();
});
test("a show waits when everybody has gone, and goes on when they're back", async () => {
  const ada = person(); const { body: { code } } = await ada.go("/api/open", { ...about, game: "dare", rounds: 1 }); await approve(ada, code); await ada.watch(code); await ada.go(`/api/start/${code}`, { alone: true });
  await ada.until(({ phase }) => phase === "opening"); ada.leave(); await new Promise((done) => setTimeout(done, 400)); assert.equal(store.room(code)!.phase, "opening");
  await ada.watch(code); await ada.until(({ phase }) => phase === "over"); ada.leave();
});
test("nobody outside a show can see, hear or play it", async () => {
  const { ada, tobi, code } = await studio(); const stranger = person(); await stranger.go("/api/me");
  assert.equal((await stranger.go(`/api/join/${code}`, { name: "Eve", agreed: true })).status, 409); assert.equal(await stranger.watch(code), 403);
  await ada.watch(code); await tobi.watch(code); await ada.go(`/api/start/${code}`, {}); const { line } = await ada.until(({ phase }) => phase === "opening");
  assert.equal((await ada.go(`/api/sound/${code}/${line!.sound}`)).body, 6000); assert.equal((await stranger.go(`/api/sound/${code}/${line!.sound}`)).status, 403);
  for (const [what, body] of [["start", {}], ["pick", { option: 1 }], ["guess", { words: "x" }], ["say", {}], ["tell", { words: "x" }], ["signal", {}]] as const) assert.ok((await stranger.go(`/api/${what}/${code}`, body)).status >= 403, what);
  await ada.go(`/api/signal/${code}`, { hi: 1 }); await new Promise((done) => setTimeout(done, 50)); assert.ok(tobi.signals.some((one: any) => one.hi === 1)); assert.ok(!ada.signals.some((one: any) => one.hi === 1)); ada.leave(); tobi.leave();
});
test("bad requests are turned away", async () => {
  const { go } = person(); await go("/api/me"); const { body: { code } } = await go("/api/open", about);
  for (const bad of [{ agreed: false }, { name: " " }, { name: "x".repeat(21) }, { game: "chess" }, { rounds: 5 }, { rounds: 0 }, { idea: " " }, { idea: "x".repeat(301) }, { colour: "red" }]) assert.equal((await go("/api/open", { ...about, ...bad })).status, 400, JSON.stringify(bad));
  assert.equal((await go("/api/open", about, { "sec-fetch-site": "cross-site" })).status, 403); assert.equal((await go("/api/open", about, { "content-type": "text/plain" })).status, 415);
  for (const path of [`/api/constructor/${code}`, `/api/nope/${code}`, "/api/start/nowhere"]) assert.equal((await go(path, {})).status, 404, path);
  for (const path of ["/..%2fpackage.json", "/%2e%2e/src/app.ts", "/data/shows.db", "/%", "/api/live/nowhere"]) assert.equal((await go(path)).status, 404, path);
  assert.equal((await go(`/api/photo/${code}`, new Uint8Array(9), { "content-type": "image/jpeg" })).status, 415); assert.equal((await go(`/api/photo/${code}`, new Uint8Array(300_001), { "content-type": "image/jpeg" })).status, 413); assert.equal((await go(`/api/hear/${code}`, new Uint8Array(9), { "content-type": "text/html" })).status, 415);
});
test("the page has its safety headers, and one person gets only so many shows a day", async () => {
  const { go } = person(); const { status, headers } = await go("/"); assert.equal(status, 200); assert.match(headers.get("content-security-policy")!, /default-src 'self'/);
  for (let i = 0; i < LIMITS.shows; i++) assert.equal((await go("/api/open", about)).status, 200); assert.equal((await go("/api/open", about)).status, 429);
});
test("only the creator settles the plan, and nobody comes in before that", async () => {
  const [ada, eve] = [person(), person()]; const { body: { code } } = await ada.go("/api/open", about); await ada.watch(code); await ada.until(({ phase }) => phase === "pitch");
  assert.ok(ada.views.at(-1)!.notice); assert.equal((await eve.go(`/api/join/${code}`, { name: "Eve", agreed: true })).status, 409); for (const [what, body] of [["approve", { title: "x" }], ["change", { words: "x" }]] as const) assert.equal((await eve.go(`/api/${what}/${code}`, body)).status, 403);
  assert.equal((await ada.go(`/api/start/${code}`, { alone: true })).status, 409); assert.equal((await ada.go(`/api/approve/${code}`, { title: " " })).status, 400);
  for (let i = 0; i < 6; i++) { assert.equal((await ada.go(`/api/change/${code}`, { words: "Make it about rice" })).status, 200); while (store.room(code)!.phase === "planning") await new Promise((done) => setTimeout(done, 5)); } assert.equal((await ada.go(`/api/change/${code}`, { words: "again" })).status, 429);
  await approve(ada, code); assert.equal((await ada.go(`/api/change/${code}`, { words: "x" })).status, 409); assert.equal((await eve.go(`/api/join/${code}`, { name: "Eve", agreed: true })).status, 200); ada.leave();
});
