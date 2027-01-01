import { randomUUID } from "node:crypto";
import { COAL } from "./knit.ts";

export const MOST_ROUNDS = 6;
export const REMEMBERED = 6;
const WARDROBE = 12;

export interface HeadStart { title: string; text: string }
export interface Round {
  id: string; task: string; title: string; intro: string; minutes: number; headStart: HeadStart; prize: string; pattern: string[];
  late: string; heckle: string;
  status: "waiting" | "playing" | "done" | "skipped";
  startedAt: number | null; appealed: boolean; verdict: string | null; points: number;
}
export type RoundDraft = Pick<Round, "task" | "title" | "intro" | "minutes" | "headStart" | "prize" | "pattern" | "late" | "heckle">;
export interface Show { id: string; day: string; opening: string; rounds: Round[]; finale: string | null }
export interface OldSweater { day: string; patterns: string[][]; points: number }
export interface Contestant { show: Show | null; dodged: string[]; wardrobe: OldSweater[]; coldOpen: string | null }
export interface Verdict { accepted: boolean; line: string; points: number }

export class Refused extends Error {
  readonly status: number;
  constructor(message: string, status = 409) { super(message); this.status = status; }
}

export const newContestant = (): Contestant => ({ show: null, dodged: [], wardrobe: [], coldOpen: null });
export const pointsOf = (show: Show) => show.rounds.reduce((sum, { points }) => sum + points, 0);
export const isOver = (show: Show) => show.rounds.every(({ status }) => status === "done" || status === "skipped");
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The sweater on the needles goes to the wardrobe before the next one starts. Unfinished rounds count as dodged. */
export function startShow(who: Contestant, day: string, opening: string, drafts: RoundDraft[]): Contestant {
  const old = putAway(who);
  const rounds = drafts.slice(0, MOST_ROUNDS).map((draft): Round => ({ ...draft, id: randomUUID(), status: "waiting", startedAt: null, appealed: false, verdict: null, points: 0 }));
  if (rounds.length === 0) throw new Refused("There's nothing to play yet. Tell Chip at least one thing.", 400);
  const back = old.dodged.filter((task) => !rounds.some((round) => same(round.task, task)));
  return { ...old, dodged: back, coldOpen: null, show: { id: randomUUID(), day, opening, rounds, finale: null } };
}

function putAway(who: Contestant): Contestant {
  if (!who.show) return who;
  const { day, rounds } = who.show;
  const played = rounds.filter(({ status }) => status === "done" || status === "skipped");
  const left = rounds.filter(({ status }) => status === "waiting" || status === "playing").map(({ task }) => task);
  const kept = played.some(({ status }) => status === "done") ? [{ day, patterns: played.map(knitted), points: pointsOf(who.show) }, ...who.wardrobe] : who.wardrobe;
  return { ...who, show: null, dodged: remember(who.dodged, left), wardrobe: kept.slice(0, WARDROBE) };
}

export const knitted = (round: Round) => (round.status === "skipped" ? COAL : round.pattern);
const remember = (dodged: string[], more: string[]) => [...more, ...dodged.filter((task) => !more.some((one) => same(one, task)))].slice(0, REMEMBERED);

function roundOf(who: Contestant, id: string) {
  const round = who.show?.rounds.find((one) => one.id === id);
  if (!round) throw new Refused("That round isn't in today's show.", 404);
  return round;
}
const change = (who: Contestant, id: string, to: Partial<Round>): Contestant => ({ ...who, show: { ...who.show!, rounds: who.show!.rounds.map((one) => (one.id === id ? { ...one, ...to } : one)) } });

export function play(who: Contestant, id: string, now: number): Contestant {
  const round = roundOf(who, id);
  if (round.status === "playing") return who;
  if (round.status !== "waiting") throw new Refused("That round is already over.");
  if (who.show!.rounds.some(({ status }) => status === "playing")) throw new Refused("Finish the round you're in first.");
  return change(who, id, { status: "playing", startedAt: now });
}

export function playing(who: Contestant, id: string): Round {
  const round = roundOf(who, id);
  if (round.status !== "playing") throw new Refused("That round isn't being played.");
  return round;
}

/** Chip can turn an answer down once. After that he takes their word, so a grumpy AI never holds anybody up. */
export function judge(who: Contestant, id: string, verdict: Verdict): Contestant {
  const round = playing(who, id);
  if (!verdict.accepted && !round.appealed) return change(who, id, { appealed: true, verdict: verdict.line });
  const points = Math.min(100, Math.max(10, Math.round(verdict.points) || 10));
  return change(who, id, { status: "done", verdict: verdict.line, points });
}

export function skip(who: Contestant, id: string): Contestant {
  const round = roundOf(who, id);
  if (round.status !== "playing" && round.status !== "waiting") throw new Refused("That round is already over.");
  return { ...change(who, id, { status: "skipped", verdict: round.heckle }), dodged: remember(who.dodged, [round.task]) };
}

export const close = (who: Contestant, finale: string): Contestant => ({ ...who, show: { ...who.show!, finale } });
export const forget = (who: Contestant, task: string): Contestant => ({ ...who, dodged: who.dodged.filter((one) => !same(one, task)) });
