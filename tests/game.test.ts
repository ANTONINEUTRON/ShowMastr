import assert from "node:assert/strict";
import { test } from "node:test";
import { gatewayIn } from "../src/connectors.ts";
import { isRight, kindsOf, nearest, numberIn, quick, settle, slipped, stepsOf, winners, type Player } from "../src/game.ts";
import { Host, readPlan } from "../src/host.ts";
import { COAL, PATTERNS, readPattern, SIZE } from "../src/knit.ts";
import { morning } from "../src/morning.ts";
import { Store } from "../src/store.ts";
import { deal, understudyPlan } from "../src/understudy.ts";

const pair = (chip = false): Player[] => ["Ada", chip ? "Chip" : "Tobi"].map((name, i) => ({ id: name, name, chip: chip && i === 1, points: 0, patches: [null, null, null] }));

test("every ready-made pattern is a full square", () => { for (const one of [...PATTERNS, COAL]) { assert.equal(one.length, SIZE); for (const row of one) assert.equal(row.length, SIZE, row); assert.deepEqual(readPattern(one), one); } });
test("a pattern a few stitches out is tidied, an empty one is refused", () => {
  const odd = readPattern(["rrrrrrrrrrrrrrr", "gg", "zzRR", ...Array(8).fill("..WWWW")])!;
  assert.ok(odd.length === SIZE && odd.every((row) => row.length === SIZE)); assert.equal(odd[2]!.slice(0, 4), "..RR");
  for (const bad of [null, "R", [], Array(12).fill("............")]) assert.equal(readPattern(bad), null);
});
test("small slips in a right guess are forgiven, wrong ones aren't", () => {
  for (const [guess, thing] of [["a toaster", "Toaster"], ["is it an UMBRELA?", "Umbrella"], ["alarm clocks", "Alarm clock"], ["zebra!", "A zebra"]] as const) assert.ok(isRight(guess, thing), guess);
  for (const [guess, thing] of [["", "Toaster"], ["the", "Toaster"], ["toast", "Toaster"], ["cat", "Bat"], ["clock", "Alarm clock"], ["elephant", "Zebra"]] as const) assert.ok(!isRight(guess, thing), guess);
});
test("forbidden words are caught, and words that only contain them aren't", () => {
  const secret = { thing: "Toaster", banned: ["bread", "hot"], badly: "" };
  assert.equal(slipped("You put Bread in it", secret), "bread"); assert.equal(slipped("it's a toaster, obviously", secret), "Toaster"); assert.equal(slipped("a photo of a hotel", secret), null); assert.equal(slipped("", secret), null);
});
test("each game has its steps, and explaining takes turns", () => {
  assert.deepEqual(kindsOf("mix", 3, 3), ["sell", "closest", "quiz"]); assert.deepEqual(kindsOf("mix", 5), ["badly", "dare", "clues", "sell", "closest"]);
  const steps = stepsOf(understudyPlan(["badly", "badly", "quiz", "dare"]), pair());
  assert.deepEqual(steps.filter(({ kind }) => kind === "badly").map(({ by }) => by), [0, 1, 1, 0]); assert.equal(steps.filter(({ kind }) => kind === "quiz").length, 3); assert.equal(steps.filter(({ last }) => last).length, 4);
  assert.match(stepsOf(understudyPlan(["badly"]), pair(true))[1]!.words, /My turn to explain/);
});
test("winning a round knits a picture, losing it knits coal, a tie pays both", () => {
  const steps = stepsOf(understudyPlan(["dare", "badly"]), pair()); const pattern = PATTERNS[0]!;
  const won = settle(pair(), steps, 0, [80, 20], [0, 0], pattern); assert.deepEqual(won.roundTo, [0]); assert.equal(won.players[0]!.patches[0], pattern); assert.equal(won.players[1]!.patches[0], COAL); assert.deepEqual(winners(won.players), [0]);
  assert.deepEqual(settle(pair(), steps, 0, [50, 50], [0, 0], pattern).roundTo, [0, 1]); assert.deepEqual(settle(pair(), steps, 0, [0, 0], [0, 0], pattern).roundTo, []);
  const half = settle(pair(), steps, 1, [30, 0], [0, 0], pattern); assert.equal(half.roundTo, null); assert.deepEqual(half.players[0]!.patches, [null, null, null]);
  assert.deepEqual(settle(pair(), steps, 2, [0, 40], half.round, pattern).roundTo, [1]); assert.deepEqual([quick(10, 10), quick(0, 10), quick(99, 10)], [100, 50, 100]);
});
test("the AI's show is checked, and broken parts come from the spare cards", () => {
  const good = { question: "Two plus two?", options: ["3", "4", "5", "6"], correct: 1, aside: "Maths!" };
  const { rounds, opening } = readPlan({ opening: " Hi\n there ", quiz: [{ title: "Sums", questions: [good, { ...good, options: ["4", "4", "5", "6"] }, { ...good, correct: 9 }] }] }, ["quiz", "dare"]);
  assert.equal(opening, "Hi there"); assert.equal(rounds[0]!.title, "Sums"); assert.deepEqual(rounds[0]!.questions[0], good); assert.equal(rounds[0]!.questions.length, 3); for (const { options, correct } of rounds[0]!.questions) { assert.equal(options.length, 4); assert.ok(options[correct]); }
  assert.ok(rounds[1]!.task); assert.throws(() => readPlan({}, ["quiz"])); assert.throws(() => readPlan(null, ["quiz"]));
});
test("the spare cards never repeat inside a show", () => { const { quiz, secrets } = deal(); for (let i = 0; i < 20; i++) { const plan = understudyPlan(["quiz", "quiz", "quiz"]); const all = plan.rounds.flatMap(({ questions }) => questions.map(({ question }) => question)); assert.equal(new Set(all).size, 9, all.join("|")); } assert.ok(quiz.length && secrets.length); });
test("Chip judges photos in order, and nothing scores nothing", async () => {
  let seen: { input: any; pictures: string[] | undefined } | null = null;
  const host = new Host(async (_, input, __, ___, pictures) => { seen = { input, pictures }; return { points: [70, 90], line: "Nice hat." }; });
  assert.deepEqual(await host.dared("Hats", pair(), [null, { photo: "abc" }]), { points: [0, 90], line: "Nice hat." });
  assert.deepEqual(seen!.pictures, ["abc"]); assert.equal(seen!.input.players[1].entry, "photo 1"); assert.equal(seen!.input.players[0].entry, "nothing at all");
});
test("the gateway is only used when this Sprite may use it", () => {
  assert.equal(gatewayIn({ match: "connected", connector: { gateway_base_url: "http://sprite.internal/v1/gateway/x/1/" } }), "http://sprite.internal/v1/gateway/x/1");
  for (const other of [null, {}, { match: "restricted", connector: { gateway_base_url: "http://x" } }, { match: "connected" }]) assert.equal(gatewayIn(other), null);
});
test("every morning Chip greets regulars once and forgets people who left", async () => {
  const store = new Store(":memory:"); const now = 100 * 86_400_000; const seat = { past: [{ with: "Tobi", won: false, points: [1, 2] as [number, number] }], used: [], greeting: null };
  store.keepSeat("a", seat, now); store.keepSeat("new", { ...seat, past: [] }, now); store.keepSeat("gone", seat, now - 31 * 86_400_000); const host = new Host(async () => ({ line: "You again." }));
  assert.equal(await morning(store, host, now), 1); assert.equal(await morning(store, host, now), 0); assert.equal(store.seat("a").greeting, "You again."); assert.equal(store.seat("gone").past.length, 0); store.shut();
});
test("the nearest number wins, level numbers share it, and silence gets nothing", () => {
  assert.deepEqual(nearest(100, [90, 120]), [100, 0]); assert.deepEqual(nearest(100, [90, 110]), [100, 100]); assert.deepEqual(nearest(100, [null, 9]), [0, 100]); assert.deepEqual(nearest(100, [null, null]), [0, 0]);
  for (const [words, number] of [["1,969", 1969], ["about 36", 36], ["-4.5", -4.5], ["lots", null], ["9".repeat(20), null]] as const) assert.equal(numberIn(words), number);
});
test("the AI's clues, products and numbers are checked too", () => {
  const clues = ["a", "b", "c", "d", "e"]; const { rounds } = readPlan({ clues: [{ mysteries: [{ thing: "Moon", clues }, { thing: "Sun", clues: ["the sun", "b", "c", "d", "e"] }] }], closest: [{ figures: [{ question: "Q?", answer: "12" }, { question: "Q?", answer: 12 }] }], sell: [{ products: [{ product: "Fog", pitch: "Buy it" }] }] }, ["clues", "closest", "sell"]);
  assert.deepEqual(rounds[0]!.mysteries[0], { thing: "Moon", clues }); assert.notEqual(rounds[0]!.mysteries[1]!.thing, "Sun"); assert.equal(rounds[1]!.figures[0]!.answer, 12); assert.equal(rounds[1]!.figures.length, 2); assert.equal(rounds[2]!.products[0]!.product, "Fog"); assert.equal(rounds[2]!.products.length, 2);
});
