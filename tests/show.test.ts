import assert from "node:assert/strict";
import { test } from "node:test";
import { gatewayIn } from "../src/connectors.ts";
import { Host, readShow, understudyShow } from "../src/host.ts";
import { COAL, PATTERNS, readPattern, SIZE } from "../src/knit.ts";
import { morning } from "../src/morning.ts";
import { close, forget, isOver, judge, knitted, newContestant, play, pointsOf, skip, startShow } from "../src/show.ts";
import { Store } from "../src/store.ts";

const begin = (list = "wash up, call the bank") => { const { opening, rounds } = understudyShow(list); return startShow(newContestant(), "2027-01-01", opening, rounds); };
const yes = { accepted: true, line: "Yes!", points: 80 };

test("every spare pattern is a full square", () => { for (const one of [...PATTERNS, COAL]) { assert.equal(one.length, SIZE); for (const row of one) assert.equal(row.length, SIZE, row); assert.deepEqual(readPattern(one), one); } });
test("a pattern a few stitches out is tidied, an empty one is refused", () => {
  const odd = readPattern(["rrrrrrrrrrrrrrr", "gg", "zzRR", ...Array(8).fill("..WWWW")])!;
  assert.equal(odd.length, SIZE); assert.ok(odd.every((row) => row.length === SIZE)); assert.equal(odd[0], "R".repeat(SIZE)); assert.equal(odd[2]!.slice(0, 4), "..RR");
  for (const bad of [null, "R", [], Array(12).fill("............"), Array(5).fill("RRRRRRRRRRRR")]) assert.equal(readPattern(bad), null);
});
test("without the AI a list still becomes a show", () => {
  assert.deepEqual(understudyShow("- wash up\n2) call the bank, and buy milk then nap").rounds.map(({ task }) => task), ["wash up", "call the bank", "buy milk", "nap"]);
  assert.equal(understudyShow(Array(20).fill("sweep the floor").join("\n")).rounds.length, 6);
});
test("the AI's show is cut to size and its gaps are filled", () => {
  const { rounds, opening } = readShow({ opening: "  Hello\n there ", rounds: [{ task: "Wash up", minutes: 9999, picture: "nope", head_start: "- one\n- two" }, { task: "" }, null] });
  assert.equal(opening, "Hello there"); assert.equal(rounds.length, 1); assert.equal(rounds[0]!.minutes, 90); assert.equal(rounds[0]!.headStart.text, "- one\n- two"); assert.ok(rounds[0]!.title && rounds[0]!.prize);
  assert.throws(() => readShow({ rounds: [] })); assert.throws(() => readShow(null));
});
test("one round at a time, and a finished one stays finished", () => {
  let who = begin(); const [a, b] = who.show!.rounds.map(({ id }) => id) as [string, string];
  who = play(who, a, 5); assert.equal(who.show!.rounds[0]!.startedAt, 5);
  assert.equal(play(who, a, 9), who); assert.throws(() => play(who, b, 6)); assert.throws(() => judge(who, b, yes));
  who = judge(who, a, yes); assert.throws(() => judge(who, a, yes)); assert.throws(() => skip(who, a)); assert.throws(() => play(who, "nope", 1));
  who = skip(who, b); assert.ok(isOver(who.show!)); assert.equal(pointsOf(who.show!), 80); assert.deepEqual(who.dodged, ["call the bank"]); assert.equal(knitted(who.show!.rounds[1]!), COAL);
});
test("Chip can say no only once", () => {
  let who = begin(); const id = who.show!.rounds[0]!.id; const no = { accepted: false, line: "Nice try.", points: 900 };
  who = judge(play(who, id, 1), id, no); assert.equal(who.show!.rounds[0]!.status, "playing");
  who = judge(who, id, no); assert.equal(who.show!.rounds[0]!.status, "done"); assert.equal(who.show!.rounds[0]!.points, 100);
});
test("a new show puts the old sweater away and remembers what was left", () => {
  let who = begin("wash up, call the bank, nap"); const ids = who.show!.rounds.map(({ id }) => id);
  who = skip(judge(play(who, ids[0]!, 1), ids[0]!, yes), ids[1]!);
  who = startShow(who, "2027-01-02", "Hi", understudyShow("Call the bank").rounds);
  assert.equal(who.wardrobe.length, 1); assert.equal(who.wardrobe[0]!.patterns.length, 2); assert.deepEqual(who.dodged, ["nap"]); assert.deepEqual(forget(who, "NAP").dodged, []);
  assert.equal(close(who, "Bye").show!.finale, "Bye");
});
test("when the AI fails, the show goes on", async () => {
  const host = new Host(() => Promise.reject(new Error("down"))); const { rounds } = await host.writeShow("wash up", []);
  assert.equal(rounds.length, 1); const who = startShow(newContestant(), "2027-01-01", "Hi", rounds);
  assert.equal((await host.judge(who.show!.rounds[0]!, "did it")).accepted, true); assert.match(await host.finale(who.show!), /show/); assert.match(await host.coldOpen(["nap"]), /nap/);
});
test("the gateway is only used when this Sprite may use it", () => {
  assert.equal(gatewayIn({ match: "connected", connector: { gateway_base_url: "http://sprite.internal/v1/gateway/x/1/" } }), "http://sprite.internal/v1/gateway/x/1");
  for (const other of [null, {}, { match: "restricted", connector: { gateway_base_url: "http://x" } }, { match: "connected" }]) assert.equal(gatewayIn(other), null);
});
test("every morning Chip greets dodgers once and forgets people who left", async () => {
  const store = new Store(":memory:"); const now = 100 * 86_400_000; let who = begin("nap"); who = skip(who, who.show!.rounds[0]!.id);
  store.put("a", who, now); store.put("b", begin(), now); store.put("gone", who, now - 31 * 86_400_000);
  const host = new Host(async () => ({ line: "You again." }));
  assert.equal(await morning(store, host, now), 1); assert.equal(await morning(store, host, now), 0);
  assert.equal(store.get("a").coldOpen, "You again."); assert.equal(store.get("gone").show, null); store.shut();
});
