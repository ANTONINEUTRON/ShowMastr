/** The rules. No clocks, no network, no AI: only what counts and who wins. */
export const GAMES = ["mix", "badly", "dare", "clues", "sell", "closest", "quiz"] as const;
export type Game = (typeof GAMES)[number];
export type Kind = Exclude<Game, "mix">;
export const ROUNDS = [1, 2, 3, 4];
export const SECONDS: Record<Kind, number> = { quiz: 15, badly: 35, dare: 30, clues: 40, sell: 30, closest: 20 };
export const QUESTIONS = 3;
/** Things to find in a clues round, and numbers in a closest round. */
export const PAIR = 2;
export const CLUES = 5;

export interface Question { question: string; options: string[]; correct: number; aside: string }
export interface Secret { thing: string; banned: string[]; badly: string }
export interface Mystery { thing: string; clues: string[] }
export interface Figure { question: string; answer: number; unit: string; aside: string }
/** `pitch`: how the host sells it, for when it's playing. */
export interface Product { product: string; pitch: string }
export interface RoundPlan { kind: Kind; title: string; intro: string; questions: Question[]; secrets: Secret[]; task: string; mysteries: Mystery[]; figures: Figure[]; products: Product[] }
/** What the creator approves before anything is written. It never gives an answer away, because they play too. */
export interface Outline { title: string; hook: string; rounds: { kind: Kind; title: string; about: string }[] }
export interface Plan { opening: string; rounds: RoundPlan[] }

/** One thing the players do. A quiz round has three, a badly round one for each player, a dare round one. */
export interface Step { kind: Kind; round: number; last: boolean; words: string; question?: Question; secret?: Secret; by?: number; task?: string; mystery?: Mystery; figure?: Figure; product?: Product }
export interface Player { id: string; name: string; ai: boolean; points: number; wins: (boolean | null)[] }
export interface Result { points: number[]; answer: string | null; roundTo: number[] | null }

const MIX = ["badly", "dare", "clues", "sell", "closest", "quiz"] as const;
/** A mix starts where their last one ended, so regulars get to all six. */
export const KINDS: readonly Kind[] = MIX;
export const kindsOf = (game: Game, rounds: number, played = 0): Kind[] => Array.from({ length: rounds }, (_, i) => (game === "mix" ? MIX[(played + i) % MIX.length]! : game));

export function stepsOf(plan: Plan, players: Player[]): Step[] {
  return plan.rounds.flatMap((round, at): Step[] => {
    const one = (last: boolean, words: string, more: Partial<Step>, first: boolean): Step => ({ kind: round.kind, round: at, last, words: first ? `${round.intro} ${words}` : words, ...more });
    if (round.kind === "dare") return [one(true, round.task, { task: round.task }, true)];
    if (round.kind === "quiz") return round.questions.map((question, i, all) => one(i === all.length - 1, question.question, { question }, i === 0));
    if (round.kind === "clues") return round.mysteries.map((mystery, i, all) => one(i === all.length - 1, i ? "Another one. What am I thinking of?" : "I'm thinking of something. The sooner you get it, the more it's worth.", { mystery }, i === 0));
    if (round.kind === "closest") return round.figures.map((figure, i, all) => one(i === all.length - 1, figure.question, { figure }, i === 0));
    if (round.kind === "sell") return [at % 2, 1 - (at % 2)].map((by, i) => {
      const product = round.products[i]!;
      const { name, ai } = players[by]!;
      return one(i === 1, ai ? `Watch a professional. ${product.pitch}` : `${name}, sell me this: ${product.product}.`, { product, by }, i === 0);
    });
    // Whoever explained first last time goes second this time.
    return [at % 2, 1 - (at % 2)].map((by, i) => {
      const secret = round.secrets[i]!;
      const { name, ai } = players[by]!;
      return one(i === 1, ai ? `My turn to explain. ${secret.badly} What is it?` : `${name}, explain the thing on your screen, badly. ${players[1 - by]!.ai ? "I'll" : players[1 - by]!.name + " will"} guess.`, { secret, by }, i === 0);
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

/** The first clue is worth it all, the last a fifth. */
export const clueWorth = (clue: number) => 100 - 20 * clue;
/** Everything for whoever is nearest. Both, if they're equally near. */
export function nearest(answer: number, said: (number | null)[]): number[] {
  const off = said.map((one) => (one === null ? Infinity : Math.abs(one - answer)));
  const best = Math.min(...off);
  return off.map((one) => (one === best && best < Infinity ? 100 : 0));
}
/** The number in "1,969" or "about 36". */
export function numberIn(words: string): number | null { const found = /-?\d[\d,\s]*(\.\d+)?/.exec(words)?.[0].replace(/[,\s]/g, ""); return found && found.length < 13 ? Number(found) : null; }

/** Half for being right, up to half for being quick. */
export const quick = (left: number, all: number) => 50 + Math.round(50 * Math.min(1, Math.max(0, left / all)));
export const within = (points: unknown, least = 0) => Math.min(100, Math.max(least, Math.round(Number(points)) || least));

/** Adds the points, and at the end of a round says who won it. A tie goes to both. */
export function settle(players: Player[], steps: Step[], at: number, points: number[], soFar: number[]): { players: Player[]; round: number[]; roundTo: number[] | null } {
  const round = soFar.map((sum, i) => sum + points[i]!);
  const { last, round: place } = steps[at]!;
  const best = Math.max(...round);
  const roundTo = last ? round.flatMap((sum, i) => (sum === best && best > 0 ? [i] : [])) : null;
  return { round, roundTo, players: players.map((one, i) => ({ ...one, points: one.points + points[i]!, wins: roundTo ? one.wins.map((won, j) => (j === place ? roundTo.includes(i) : won)) : one.wins })) };
}
export const winners = (players: Player[]) => { const best = Math.max(...players.map(({ points }) => points)); return players.flatMap(({ points }, i) => (points === best ? [i] : [])); };
export const both = (names: string[]) => names.join(" and ");
