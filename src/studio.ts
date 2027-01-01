import { randomBytes } from "node:crypto";
import { BIT_RATE } from "./connectors.ts";
import { both, CLUES, clueWorth, GAMES, isRight, nearest, numberIn, quick, ROUNDS, SECONDS, settle, slipped, stepsOf, winners, type Game, type Outline, type Plan, type Player, type Result, type Step } from "./game.ts";
import type { Episode, Host, Moment, Package } from "./host.ts";
import type { Store } from "./store.ts";

/** `planning`: the episode is being thought up. `pitch`: its creator approves it or asks for changes. Only then can a guest come in. */
export type Phase = "planning" | "pitch" | "lobby" | "writing" | "opening" | "intro" | "act" | "judging" | "reveal" | "finale" | "over";
type Entry = { photo: string } | { words: string } | null;
export interface Room {
  code: string; made: number; players: Player[]; game: Game; rounds: number; idea: string; colour: string;
  outline: Outline | null; changes: number; notice: string | null; story: Moment[]; pack: Package | null;
  phase: Phase; plan: Plan | null; steps: Step[]; at: number; line: { words: string; sound: string | null } | null;
  began: number; until: number | null; result: Result | null; soFar: number[];
  picks: ({ option: number; left: number } | null)[]; guesses: { by: number; words: string; right: boolean; left: number; clue: number }[]; heard: string | null; shown: boolean[];
  /** How many clues are out, less one. */
  clue: number; numbers: (number | null)[];
}
/** `past`: the episodes they created. `idea`: what ShowMastr suggests they make next. */
export interface Seat { past: Episode[]; used: string[]; idea: string | null }
export class Refused extends Error {
  readonly status: number;
  constructor(message: string, status = 409) { super(message); this.status = status; }
}

const HOST: Omit<Player, "wins"> = { id: "host", name: "The Host", ai: true, points: 0 };
const WAIT_FOR_ENTRIES = 9000;
const VOICE_WAIT = 7000;
const GUESSES = 25;
const CHANGES = 6;
const NOT_ABOUT_IT = "ShowMastr can’t reach its writer right now, so this is a ready-made show and not about your idea.";
const REMEMBERED = { past: 10, used: 40 };

export interface Tools { store: Store; host: () => Host; speak: (words: string) => Promise<Uint8Array>; changed: (room: Room) => void; here: (code: string) => boolean; pace?: number }

/** Runs every show. The clocks are here, so both players always see the same thing at the same time. */
export class Studio {
  private readonly rooms = new Map<string, Room>();
  /** Goes up whenever a show moves on, so anything still on its way from before is ignored. */
  private readonly turns = new Map<string, number>();
  private readonly waiting = new Set<string>();
  /** Photos never touch the disk. They're gone once they've been judged. */
  private readonly entries = new Map<string, Entry[]>();
  /** Scripts being written while people are still arriving. */
  private readonly scripts = new Map<string, Promise<void>>();
  private readonly tools: Tools;
  private readonly pace: number;
  constructor(tools: Tools) { this.tools = tools; this.pace = tools.pace ?? 1; }

  get(code: string): Room {
    const known = this.rooms.get(code) ?? this.tools.store.room(code);
    if (!known) throw new Refused("There's no show at this address. It may be over. Start a new one!", 404);
    if (!this.rooms.has(code)) {
      this.rooms.set(code, known);
      // The Sprite was restarted in the middle of it: play the step they were on again.
      if (!["pitch", "lobby", "over"].includes(known.phase)) this.waiting.add(code);
    }
    return known;
  }
  placeOf(room: Room, seat: string) {
    const place = room.players.findIndex(({ id }) => id === seat);
    if (place < 0) throw new Refused("You're not in this show.", 403);
    return place;
  }

  open(seat: string, about: { name: string; game: string; rounds: number; idea: string; colour: string }): Room {
    const game = GAMES.find((one) => one === about.game);
    if (!game || !ROUNDS.includes(about.rounds)) throw new Refused("Pick a game and how many rounds.", 400);
    if (!/^#[0-9a-f]{6}$/i.test(about.colour)) throw new Refused("Pick a colour.", 400);
    const room: Room = { code: randomBytes(9).toString("base64url"), made: Date.now(), players: [{ id: seat, name: about.name, ai: false, points: 0, wins: [] }], game, rounds: about.rounds, idea: about.idea, colour: about.colour, outline: null, changes: 0, notice: null, story: [], pack: null, phase: "planning", plan: null, steps: [], at: 0, line: null, began: 0, until: null, result: null, soFar: [0, 0], picks: [], guesses: [], heard: null, shown: [], clue: 0, numbers: [] };
    this.rooms.set(room.code, room);
    this.go(this.propose(room));
    return room;
  }
  private async propose(room: Room, change?: string) {
    const turn = this.move(room, "planning");
    const { past } = this.tools.store.seat(room.players[0]!.id);
    const { idea, game, rounds, outline: current } = room;
    const { spare, ...outline } = await this.tools.host().outline({ idea, creator: room.players[0]!.name, game, rounds, past, ...(change && current && { change, current }) });
    if (this.stale(room, turn)) return;
    // A change that failed leaves the plan as it was.
    if (spare && change) room.notice = "ShowMastr couldn’t make that change just now. Try again, or go with this plan.";
    else Object.assign(room, { outline, notice: spare ? NOT_ABOUT_IT : null });
    this.move(room, "pitch");
  }
  private pitching(room: Room, seat: string) {
    if (this.placeOf(room, seat) !== 0) throw new Refused("Only the person who made the show can do that.", 403);
    if (room.phase !== "pitch") throw new Refused("The plan is already settled.");
  }
  change(room: Room, seat: string, wish: string) {
    this.pitching(room, seat);
    if (room.changes >= CHANGES) throw new Refused("That’s all the changes for this one. Approve it, or start again with a new idea.", 429);
    room.changes++;
    this.go(this.propose(room, wish));
  }
  approve(room: Room, seat: string, title: string) {
    this.pitching(room, seat);
    room.outline!.title = title;
    this.move(room, "lobby");
    void this.prepare(room);
  }
  /** Writes the script once, however often it's asked for. */
  private prepare(room: Room) {
    const writing = this.scripts.get(room.code) ?? (async () => {
      const { spare, ...plan } = await this.tools.host().script(room.outline!, room.idea, room.players[0]!.name, this.tools.store.seat(room.players[0]!.id).used);
      room.plan = plan;
      if (spare) room.notice = NOT_ABOUT_IT;
      this.keep(room);
    })().catch((error: unknown) => console.error(`A script stopped: ${error instanceof Error ? error.message : "unknown"}`)).finally(() => this.scripts.delete(room.code));
    this.scripts.set(room.code, writing);
    return writing;
  }
  join(code: string, seat: string, name: string): Room {
    const room = this.get(code);
    if (room.players.some(({ id }) => id === seat)) return room;
    if (room.phase === "planning" || room.phase === "pitch") throw new Refused("This show is still being planned. Try the link again in a minute.");
    if (room.phase !== "lobby" || room.players.length > 1) throw new Refused("This show already has its two players. Make your own!");
    const taken = room.players[0]!.name.toLowerCase() === name.toLowerCase();
    room.players.push({ id: seat, name: taken ? `${name} 2` : name, ai: false, points: 0, wins: [] });
    this.keep(room);
    return room;
  }
  start(room: Room, seat: string, alone: boolean) {
    if (this.placeOf(room, seat) !== 0) throw new Refused("Only the person who made the show can start it.", 403);
    if (room.phase !== "lobby" && room.phase !== "over") throw new Refused(room.phase === "pitch" || room.phase === "planning" ? "Approve the plan first." : "The show is already on.");
    if (room.players.length === 1) {
      if (!alone) throw new Refused("Your guest isn't here yet.");
      room.players.push({ ...HOST, wins: [] });
    }
    room.players = room.players.map((one) => ({ ...one, points: 0, wins: Array<null>(room.rounds).fill(null) }));
    // The same show again needs new questions.
    if (room.phase === "over") room.plan = null;
    Object.assign(room, { story: [], pack: null, steps: [], at: 0, soFar: [0, 0], result: null, line: null });
    this.go(this.write(room));
  }

  private async write(room: Room) {
    const turn = this.move(room, "writing");
    if (!room.plan) await this.prepare(room);
    if (this.stale(room, turn)) return;
    const [creator, guest] = room.players;
    const opening = room.plan!.opening.replaceAll("{creator}", creator!.name).replaceAll("{guest}", guest!.ai ? "yours truly" : guest!.name);
    room.steps = stepsOf(room.plan!, room.players);
    await this.speak(room, "opening", opening, () => this.enter(room, 0));
  }

  private async enter(room: Room, at: number) {
    if (!this.tools.here(room.code)) { room.at = at; this.waiting.add(room.code); return this.keep(room); }
    const step = room.steps[at]!;
    if (at === 0 || step.round !== room.steps[at - 1]!.round) room.soFar = [0, 0];
    this.entries.set(room.code, [null, null]);
    Object.assign(room, { at, result: null, picks: [null, null], guesses: [], heard: null, shown: [false, false], clue: 0, numbers: [null, null] });
    await this.speak(room, "intro", step.words, () => {
      // The host has just made its pitch, and marks its own work.
      if (step.kind === "sell" && room.players[step.by!]!.ai) return this.reveal(room, this.only(step.by!, 40 + Math.floor(Math.random() * 41)), "I thought that went rather well. I marked it myself, so it must be fair.", null);
      this.act(room);
    });
  }
  private only(place: number, points: number) { return [0, 1].map((i) => (i === place ? points : 0)); }
  /** Somebody is back, so a show that was waiting for them goes on. */
  back(room: Room) {
    if (!this.waiting.delete(room.code)) return;
    if (room.phase === "planning") this.go(this.propose(room));
    else if (room.steps.length === 0) this.go(this.write(room));
    else if (room.phase === "finale") this.over(room);
    else this.go(this.enter(room, room.at));
  }

  private act(room: Room) {
    const step = room.steps[room.at]!;
    const time = SECONDS[step.kind] * 1000;
    room.began = Date.now();
    room.until = room.began + time * this.pace;
    const turn = this.move(room, "act");
    this.later(room, turn, time, () => this.endAct(room));
    const ai = room.players.findIndex((one) => one.ai);
    if (step.question && ai >= 0) {
      const { correct } = step.question;
      this.later(room, turn, 3000 + Math.random() * 7000, () => this.choose(room, ai, Math.random() < 0.6 ? correct : (correct + 1 + Math.floor(Math.random() * 3)) % 4));
    }
    if (step.mystery) {
      const each = time / CLUES;
      for (let clue = 1; clue < CLUES; clue++) this.later(room, turn, each * clue, () => { room.clue = clue; this.keep(room); });
      if (ai >= 0 && Math.random() < 0.6) this.later(room, turn, each * (2.5 + Math.random() * 2.4), () => this.tryGuess(room, ai, step.mystery!.thing));
    }
    if (step.figure && ai >= 0) this.later(room, turn, 3000 + Math.random() * 6000, () => this.setNumber(room, ai, Math.round(step.figure!.answer * (step.figure!.unit ? 0.6 + Math.random() * 0.9 : 0.985 + Math.random() * 0.03))));
  }
  private left(room: Room) { return Math.max(0, (room.until ?? 0) - Date.now()); }
  private now(room: Room, ...kinds: Step["kind"][]) {
    const step = room.steps[room.at];
    if (room.phase !== "act" || !step || !kinds.includes(step.kind)) throw new Refused("Too late, that one's over.");
    return step;
  }

  pick(room: Room, seat: string, option: number) {
    this.now(room, "quiz");
    if (!Number.isInteger(option) || option < 0 || option > 3) throw new Refused("Pick one of the four.", 400);
    this.choose(room, this.placeOf(room, seat), option);
  }
  private choose(room: Room, place: number, option: number) {
    if (room.picks[place]) return;
    room.picks[place] = { option, left: this.left(room) };
    if (room.picks.every(Boolean)) return this.endAct(room);
    this.keep(room);
  }
  guess(room: Room, seat: string, words: string) {
    const step = this.now(room, "badly", "clues");
    const by = this.placeOf(room, seat);
    if (step.mystery && room.guesses.some((one) => one.by === by && one.clue === room.clue)) throw new Refused("One guess for each clue. Wait for the next!");
    if (by === step.by) throw new Refused("You're explaining this one. No guessing!");
    if (room.guesses.length >= GUESSES) throw new Refused("That's enough guesses for this one.", 429);
    this.tryGuess(room, by, words);
  }
  private tryGuess(room: Room, by: number, words: string) {
    const step = room.steps[room.at]!;
    const right = isRight(words, (step.secret ?? step.mystery)!.thing);
    room.guesses.push({ by, words, right, left: this.left(room), clue: room.clue });
    if (right) this.endAct(room); else this.keep(room);
  }
  number(room: Room, seat: string, words: string) {
    this.now(room, "closest");
    const said = numberIn(words);
    if (said === null) throw new Refused("Type a number, in digits.", 400);
    this.setNumber(room, this.placeOf(room, seat), said);
  }
  private setNumber(room: Room, place: number, said: number) {
    if (room.numbers[place] !== null) return;
    room.numbers[place] = said;
    if (room.numbers.every((one) => one !== null)) return this.endAct(room);
    this.keep(room);
  }
  /** What the person explaining said, once their microphone has been listened to. */
  hear(room: Room, seat: string, words: string) {
    const step = room.steps[room.at];
    if ((step?.kind !== "badly" && step?.kind !== "sell") || (room.phase !== "act" && room.phase !== "judging") || this.placeOf(room, seat) !== step.by) throw new Refused("Nobody's listening for that right now.");
    room.heard ??= words;
    if (step.kind === "sell" || room.phase === "judging" || room.players[1 - step.by!]!.ai) this.go(this.judge(room)); else this.keep(room);
  }
  show(room: Room, seat: string, entry: Exclude<Entry, null>) {
    const step = room.steps[room.at];
    if (step?.kind !== "dare" || (room.phase !== "act" && room.phase !== "judging")) throw new Refused("The judging is over.");
    const place = this.placeOf(room, seat);
    const entries = this.entries.get(room.code)!;
    if (entries[place]) return;
    entries[place] = entry;
    room.shown[place] = true;
    if (room.players.every((one, i) => one.ai || entries[i])) this.go(this.judge(room)); else this.keep(room);
  }

  private endAct(room: Room) {
    const step = room.steps[room.at]!;
    if (step.kind === "quiz") return this.markQuiz(room, step);
    if (step.kind === "clues") return this.markClues(room, step);
    if (step.kind === "closest") return this.markClosest(room, step);
    const aiExplained = step.kind === "badly" && room.players[step.by!]!.ai;
    if (aiExplained || (step.kind === "badly" && room.heard !== null)) return this.go(this.judge(room));
    // The last words and the photos are still on their way.
    const turn = this.move(room, "judging");
    this.later(room, turn, WAIT_FOR_ENTRIES, () => this.go(this.judge(room)));
  }

  private markQuiz(room: Room, { question }: Step) {
    const { options, correct, aside } = question!;
    const points = room.picks.map((one) => (one?.option === correct ? quick(one.left, SECONDS.quiz * 1000 * this.pace) : 0));
    const right = room.players.filter((_, i) => points[i]).map(({ name }) => name);
    const who = right.length === 2 ? "You both got it!" : right.length ? `${right[0]} got it!` : "Nobody got it!";
    this.go(this.reveal(room, points, `It's ${options[correct]}. ${who} ${aside}`, options[correct]!));
  }

  private markClues(room: Room, { mystery }: Step) {
    const found = room.guesses.find(({ right }) => right);
    const thing = mystery!.thing;
    if (!found) return this.go(this.reveal(room, [0, 0], `It was: ${thing}. Five clues, and nobody got there.`, thing));
    const clues = found.clue === 0 ? "one clue" : `${found.clue + 1} clues`;
    this.go(this.reveal(room, this.only(found.by, clueWorth(found.clue)), `It was: ${thing}. ${room.players[found.by]!.name} got it with ${clues}!`, thing));
  }
  private markClosest(room: Room, { figure }: Step) {
    const { answer, unit, aside } = figure!;
    const points = nearest(answer, room.numbers);
    const near = room.players.filter((_, i) => points[i]).map(({ name }) => name);
    const who = near.length === 0 ? "Nobody gave me a number." : near.length === 2 ? "You're exactly as close as each other!" : `${near[0]} is ${room.numbers[points.indexOf(100)] === answer ? "bang on" : "closest"}!`;
    this.go(this.reveal(room, points, `It's ${answer}${unit ? ` ${unit}` : ""}. ${who} ${aside}`, `${answer}${unit ? ` ${unit}` : ""}`));
  }

  private async judge(room: Room) {
    const step = room.steps[room.at]!;
    const turn = this.move(room, "judging");
    const host = this.tools.host();
    if (step.kind === "dare") {
      const entries = this.entries.get(room.code)!;
      this.entries.set(room.code, [null, null]);
      const { points, line } = await host.dared(step.task!, room.players, entries);
      if (!this.stale(room, turn)) await this.reveal(room, points, line, null);
      return;
    }
    const by = step.by!;
    if (step.product) {
      const { points, line } = room.heard ? await host.pitched(room.players[by]!.name, step.product, room.heard) : { points: [0], line: "Not one word! The product sold itself, straight back to the warehouse." };
      if (!this.stale(room, turn)) await this.reveal(room, this.only(by, points[0]!), line, null);
      return;
    }
    const secret = step.secret!;
    const other = 1 - by;
    const found = room.guesses.find(({ right }) => right);
    const points = [0, 0];
    points[other] = found ? quick(found.left, SECONDS.badly * 1000 * this.pace) : 0;
    let line = "";
    if (room.players[by]!.ai) {
      points[by] = found ? 0 : 40;
      line = found ? "You got it! I made that far too easy." : "Nobody got it, so those points are mine.";
    } else if (!room.heard) {
      points[by] = found ? 50 : 0;
      line = found ? "I didn't catch a word of that, but it worked!" : "Not a word! Bold, but there are no points for silence.";
    } else {
      const slip = slipped(room.heard, secret);
      const aiGuess = room.players[other]!.ai ? await host.guess(room.heard) : null;
      if (aiGuess && isRight(aiGuess, secret.thing) && !slip) points[other] = 60;
      const guessed = points[other]! > 0;
      const ruling = slip ? { points: [0], line: `You said ${slip}! That was on the banned list, so no points for you.` } : await host.explained(room.players[by]!.name, secret, room.heard, guessed);
      points[by] = guessed ? ruling.points[0]! : Math.floor(ruling.points[0]! / 2);
      line = `${aiGuess ? `My guess is ${aiGuess}. ` : ""}${ruling.line}`;
    }
    if (!this.stale(room, turn)) await this.reveal(room, points, `It was: ${secret.thing}. ${line}`, secret.thing);
  }

  private async reveal(room: Room, points: number[], words: string, answer: string | null) {
    const { round } = room.steps[room.at]!;
    const settled = settle(room.players, room.steps, room.at, points, room.soFar);
    const { roundTo } = settled;
    const names = roundTo?.map((i) => room.players[i]!.name) ?? [];
    const closing = roundTo === null ? "" : names.length ? ` Round ${round + 1} goes to ${both(names)}!` : ` Nobody takes round ${round + 1}.`;
    const turn = this.move(room, "judging");
    const line = await this.voiced(room, words + closing);
    if (this.stale(room, turn)) return;
    Object.assign(room, { players: settled.players, soFar: settled.round, result: { points, answer, roundTo }, line });
    const { kind } = room.steps[room.at]!;
    room.story.push({ step: room.at, round: room.plan!.rounds[round]!.title, game: kind, said: `${room.heard ? `A player said: "${room.heard.slice(0, 300)}" ` : ""}Host: ${words.slice(0, 300)}`, points });
    const now = this.move(room, "reveal");
    this.later(room, now, Math.max(4500, line.lasts) + 900, () => this.go(room.at + 1 < room.steps.length ? this.enter(room, room.at + 1) : this.finish(room)));
  }

  private async finish(room: Room) {
    const turn = this.move(room, "judging");
    const won = winners(room.players);
    const { line, pack } = await this.tools.host().wrap(room.outline!, room.idea, room.players.map(({ name, points }) => ({ name, points })), both(won.map((i) => room.players[i]!.name)), room.story);
    if (this.stale(room, turn)) return;
    room.pack = pack;
    this.remember(room, won);
    await this.speak(room, "finale", line, () => this.over(room), 6000);
  }
  private over(room: Room) { this.move(room, "over"); }
  private remember(room: Room, won: number[]) {
    const { store } = this.tools;
    const used = room.steps.flatMap(({ question, secret, task, mystery, figure, product }) => question?.question ?? secret?.thing ?? task ?? mystery?.thing ?? figure?.question ?? product?.product ?? []);
    room.players.forEach((one, i) => {
      if (one.ai) return;
      const other = room.players[1 - i]!;
      const seat = store.seat(one.id);
      store.keepSeat(one.id, { used: [...used, ...seat.used].slice(0, REMEMBERED.used), idea: i === 0 ? null : seat.idea, past: i === 0 ? [{ title: room.outline!.title, idea: room.idea, with: other.name, won: won.includes(i), points: [one.points, other.points] as [number, number] }, ...seat.past].slice(0, REMEMBERED.past) : seat.past });
    });
  }

  /** Has the line ready before anybody sees it, so the words and the voice arrive together. */
  private async speak(room: Room, phase: Phase, words: string, then: () => unknown, extra = 0) {
    const turn = this.turns.get(room.code)!;
    const line = await this.voiced(room, words);
    if (this.stale(room, turn)) return;
    room.line = line;
    this.later(room, this.move(room, phase), line.lasts + 700 + extra, () => this.go(then()));
  }
  private async voiced(room: Room, words: string) {
    const { store, speak } = this.tools;
    const reading = 1200 + words.split(/\s+/).length * 370;
    const sound = store.addLine(room.code, words);
    let audio = store.line(room.code, sound)!.audio;
    if (!audio) {
      let clock: NodeJS.Timeout | undefined;
      const tooLong = new Promise<null>((done) => { clock = setTimeout(done, VOICE_WAIT, null); });
      audio = await Promise.race([speak(words).catch((error: unknown) => { console.warn(`Speaking failed: ${error instanceof Error ? error.message : "unknown"}`); return null; }), tooLong]);
      clearTimeout(clock);
      if (audio) store.keepAudio(sound, audio);
    }
    return { words, sound: audio ? sound : null, lasts: audio ? (audio.byteLength * 8000) / BIT_RATE : reading };
  }

  private move(room: Room, phase: Phase) {
    const turn = (this.turns.get(room.code) ?? 0) + 1;
    this.turns.set(room.code, turn);
    room.phase = phase;
    if (phase !== "act") room.until = null;
    this.keep(room);
    return turn;
  }
  /** One show going wrong must never take the others down with it. */
  private go(work: unknown) { Promise.resolve(work).catch((error: unknown) => console.error(`A show stopped: ${error instanceof Error ? error.message : "unknown"}`)); }
  private stale(room: Room, turn: number) { return this.turns.get(room.code) !== turn; }
  private later(room: Room, turn: number, wait: number, then: () => void) { setTimeout(() => { if (!this.stale(room, turn)) try { then(); } catch (error) { this.go(Promise.reject(error)); } }, wait * this.pace).unref(); }
  private keep(room: Room) { this.tools.store.keepRoom(room); this.tools.changed(room); }
}

/** What one player may see. Answers and the other player's secret stay on the server until they're out. */
export function viewFor(room: Room, me: number, here: boolean[]) {
  const step = room.steps[room.at];
  const out = room.phase === "reveal";
  const playing = step && ["intro", "act", "judging", "reveal"].includes(room.phase);
  return {
    code: room.code, me, phase: room.phase, game: room.game, rounds: room.rounds, idea: me === 0 ? room.idea : null, colour: room.colour, outline: room.outline, notice: me === 0 ? room.notice : null, changesLeft: CHANGES - room.changes, line: room.line && { words: room.line.words, sound: room.line.sound }, until: room.until, began: room.began, now: Date.now(),
    players: room.players.map(({ name, ai, points, wins }, i) => ({ name, ai, points, wins, here: ai || here[i] === true })),
    step: playing ? {
      kind: step.kind, round: step.round, title: room.plan!.rounds[step.round]!.title, id: `${room.at}`, by: step.by ?? null, task: step.task ?? null, product: step.product?.product ?? null, figure: step.figure?.question ?? null, seconds: SECONDS[step.kind],
      clues: step.mystery ? step.mystery.clues.slice(0, room.phase === "intro" ? 0 : out ? CLUES : room.clue + 1) : null, waiting: step.mystery !== undefined && room.guesses.some((one) => one.by === me && one.clue === room.clue),
      numbers: (room.numbers ?? []).map((one, i) => (one === null ? null : out || i === me ? one : "in")),
      question: step.question ? { question: step.question.question, options: step.question.options, correct: out ? step.question.correct : null } : null,
      secret: step.secret && (step.by === me || out) && !room.players[step.by!]!.ai ? { thing: step.secret.thing, banned: step.secret.banned } : null,
      clue: step.secret && room.players[step.by!]!.ai ? step.secret.badly : null,
      picked: room.picks.map((one, i) => (one ? (out || i === me ? one.option : -1) : null)), guesses: room.guesses.map(({ by, words, right }) => ({ by, words, right })), heard: room.heard !== null, shown: room.shown,
    } : null,
    result: out ? room.result : null, winners: room.phase === "finale" || room.phase === "over" ? winners(room.players) : null, pack: room.phase === "finale" || room.phase === "over" ? room.pack : null,
  };
}
