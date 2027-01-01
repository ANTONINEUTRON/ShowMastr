import { COAL } from "./knit.ts";

/** The rules. No clocks, no network, no AI: only what counts and who wins. */
export const GAMES = ["badly", "quiz", "dare", "mix"] as const;
export type Game = (typeof GAMES)[number];
export type Kind = Exclude<Game, "mix">;
export const ROUNDS = [1, 3, 5];
export const SECONDS: Record<Kind, number> = { quiz: 15, badly: 35, dare: 30 };
export const QUESTIONS = 3;

export interface Question { question: string; options: string[]; correct: number; aside: string }
export interface Secret { thing: string; banned: string[]; badly: string }
export interface RoundPlan { kind: Kind; title: string; intro: string; pattern: string[]; questions: Question[]; secrets: Secret[]; task: string }
export interface Plan { opening: string; rounds: RoundPlan[] }

/** One thing the players do. A quiz round has three, a badly round one for each player, a dare round one. */
export interface Step { kind: Kind; round: number; last: boolean; words: string; question?: Question; secret?: Secret; by?: number; task?: string }
export interface Player { id: string; name: string; chip: boolean; points: number; patches: (string[] | null)[] }
export interface Result { points: number[]; answer: string | null; roundTo: number[] | null }

export const kindsOf = (game: Game, rounds: number): Kind[] => Array.from({ length: rounds }, (_, i) => (game === "mix" ? (["badly", "dare", "quiz"] as const)[i % 3]! : game));

export function stepsOf(plan: Plan, players: Player[]): Step[] {
  return plan.rounds.flatMap((round, at): Step[] => {
    const one = (last: boolean, words: string, more: Partial<Step>, first: boolean): Step => ({ kind: round.kind, round: at, last, words: first ? `${round.intro} ${words}` : words, ...more });
    if (round.kind === "dare") return [one(true, round.task, { task: round.task }, true)];
    if (round.kind === "quiz") return round.questions.map((question, i, all) => one(i === all.length - 1, question.question, { question }, i === 0));
    // Whoever explained first last time goes second this time.
    return [at % 2, 1 - (at % 2)].map((by, i) => {
      const secret = round.secrets[i]!;
      const { name, chip } = players[by]!;
      return one(i === 1, chip ? `My turn to explain. ${secret.badly} What is it?` : `${name}, explain the thing on your screen, badly. ${players[1 - by]!.chip ? "I'll" : players[1 - by]!.name + " will"} guess.`, { secret, by }, i === 0);
    });
  });
}

const plain = (words: string) => words.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]/gu, "").replace(/\b(a|an|the|my|your|some)\b/g, " ").replace(/\s+/g, " ").trim();
/** A right answer with a small slip in it is still right. */
export function isRight(guess: string, thing: string): boolean {
  const [said, wanted] = [plain(guess), plain(thing)];
  if (!said || !wanted) return false;
  if (` ${said} `.includes(` ${wanted} `) || said === `${wanted}s` || `${said}s` === wanted) return true;
  if (wanted.length < 5) return false;
  const [heard, long] = [said.split(" "), wanted.split(" ").length];
  return heard.some((_, i) => i + long <= heard.length && slips(heard.slice(i, i + long).join(" "), wanted) <= (wanted.length > 8 ? 2 : 1));
}
function slips(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((next, up, j) => [...next, j === 0 ? i : Math.min(up + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))], []);
  return row[b.length]!;
}
/** The forbidden word they said, if any. */
export const slipped = (said: string, { thing, banned }: Secret) => [thing, ...banned].find((word) => plain(word) !== "" && new RegExp(` ${plain(word)}(s|es)? `).test(` ${plain(said)} `)) ?? null;

/** Half for being right, up to half for being quick. */
export const quick = (left: number, all: number) => 50 + Math.round(50 * Math.min(1, Math.max(0, left / all)));
export const within = (points: unknown, least = 0) => Math.min(100, Math.max(least, Math.round(Number(points)) || least));

/** Adds the points, and at the end of a round knits: a picture for whoever won it, coal for whoever didn't. A tie pays both. */
export function settle(players: Player[], steps: Step[], at: number, points: number[], soFar: number[], pattern: string[]): { players: Player[]; round: number[]; roundTo: number[] | null } {
  const round = soFar.map((sum, i) => sum + points[i]!);
  const { last, round: place } = steps[at]!;
  const best = Math.max(...round);
  const roundTo = last ? round.flatMap((sum, i) => (sum === best && best > 0 ? [i] : [])) : null;
  return { round, roundTo, players: players.map((one, i) => ({ ...one, points: one.points + points[i]!, patches: roundTo ? one.patches.map((patch, j) => (j === place ? (roundTo.includes(i) ? pattern : COAL) : patch)) : one.patches })) };
}
export const winners = (players: Player[]) => { const best = Math.max(...players.map(({ points }) => points)); return players.flatMap(({ points }, i) => (points === best ? [i] : [])); };
export const both = (names: string[]) => names.join(" and ");
