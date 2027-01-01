import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { listen, ready, speak } from "./connectors.ts";
import { Host } from "./host.ts";
import type { Store } from "./store.ts";
import { Refused, Studio, viewFor, type Room } from "./studio.ts";

const PUBLIC = join(fileURLToPath(new URL(".", import.meta.url)), "../public");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".txt": "text/plain; charset=utf-8" };
const HEADERS = {
  "content-security-policy": "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; connect-src 'self'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "permissions-policy": "camera=(self), geolocation=(), microphone=(self)",
};
/** How much one day of a public page may cost. */
export const LIMITS = { shows: 12, showsAnAddress: 60, ai: Number(process.env.AI_A_DAY ?? 3000), voice: Number(process.env.VOICE_A_DAY ?? 6000) };
const LONGEST_SOUND = 1_500_000;
const LONGEST_PHOTO = 300_000;
const HEARTBEAT = 15_000;
const SOUND = /^audio\/(webm|mp4|ogg|mpeg|wav)\b/;

export interface About { store: Store; host?: Host; voice?: { speak: typeof speak; listen: typeof listen }; pace?: number }

export function makeApp({ store, host = new Host(), voice = { speak, listen }, pace = 1 }: About) {
  const understudy = new Host(() => Promise.reject(new Error("today's AI limit is reached")));
  const live = new Map<string, Map<string, ServerResponse>>();
  const here = (room: Room) => room.players.map(({ id }) => live.get(room.code)?.has(id) === true);
  const send = (line: ServerResponse, what: string, body: unknown) => line.write(`event: ${what}\ndata: ${JSON.stringify(body)}\n\n`);
  const tell = (room: Room) => { for (const [seat, line] of live.get(room.code) ?? []) send(line, "show", viewFor(room, room.players.findIndex(({ id }) => id === seat), here(room))); };
  const studio = new Studio({
    store, pace, changed: tell, here: (code) => (live.get(code)?.size ?? 0) > 0,
    host: () => (store.use("ai", LIMITS.ai) ? host : understudy),
    speak: (words) => (store.use("voice", LIMITS.voice) ? voice.speak(words) : Promise.reject(new Error("today's voice limit is reached"))),
  });
  const allowShow = (seat: string, from: string) => { if (!store.use(`shows:${seat}`, LIMITS.shows) || !store.use(`shows:${from}`, LIMITS.showsAnAddress)) throw new Refused("That’s all the shows for today. Come back tomorrow.", 429); };
  const agreed = (body: Body) => { if (body.agreed !== true) throw new Refused("Tick the box first, so we know you’re 18 and happy to be filmed.", 400); };

  type Body = Record<string, unknown>;
  /** Everything a player can do in a show they're in. */
  const moves: Record<string, (room: Room, seat: string, body: Body, from: string) => void> = {
    start(room, seat, body, from) { studio.placeOf(room, seat); if (room.phase === "over") allowShow(seat, from); studio.start(room, seat, body.alone === true); },
    change: (room, seat, body) => studio.change(room, seat, words(body.words, 300, "Say what to change first.")),
    approve: (room, seat, body) => studio.approve(room, seat, words(body.title, 60, "Give the episode a title.")),
    pick: (room, seat, body) => studio.pick(room, seat, Number(body.option)),
    guess: (room, seat, body) => studio.guess(room, seat, words(body.words, 60, "Type a guess first.")),
    number: (room, seat, body) => studio.number(room, seat, words(body.words, 30, "Type a number first.")),
    say: (room, seat, body) => studio.hear(room, seat, typeof body.words === "string" ? body.words.trim().slice(0, 800) : ""),
    tell: (room, seat, body) => studio.show(room, seat, { words: words(body.words, 200, "Say what you’re doing first.") }),
    // Passed straight to the other player and never kept: how the two browsers find each other for the video.
    signal(room, seat, body) { const me = studio.placeOf(room, seat); const other = room.players[1 - me]; const line = other && live.get(room.code)?.get(other.id); if (line) send(line, "signal", body); },
  };

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const { pathname } = new URL(request.url ?? "/", "http://here");
    const method = request.method ?? "GET";
    if (pathname === "/api/health") return json(response, 200, { ok: true, connectors: await ready() });
    if (!pathname.startsWith("/api/")) return page(pathname, method, response);

    const seat = contestant(request, response);
    const [, , what = "", code = "", rest = ""] = pathname.split("/");
    if (method === "GET") {
      if (what === "me") return json(response, 200, { idea: store.seat(seat).idea, past: store.seat(seat).past.map(({ title, with: guest, points, won }) => ({ title, with: guest, points, won })) });
      if (what === "look") { const room = studio.get(code); return json(response, 200, { by: room.players[0]!.name, title: room.outline?.title ?? null, hook: room.outline?.hook ?? null, game: room.game, rounds: room.rounds, phase: room.phase, mine: room.players.some(({ id }) => id === seat), full: room.players.length > 1 }); }
      if (what === "live") return watch(studio.get(code), seat, response);
      if (what === "sound") { const room = studio.get(code); studio.placeOf(room, seat); return sound(room, rest, response); }
      throw new Refused("No such thing.", 404);
    }
    if (method !== "POST") throw new Refused("Not that way.", 405);
    // Another site can't make somebody's browser play for them.
    if (request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin") throw new Refused("Not from there.", 403);

    const type = request.headers["content-type"] ?? "";
    if (what === "hear") return hear(request, response, studio.get(code), seat, type);
    if (what === "photo") {
      const room = studio.get(code);
      if (type !== "image/jpeg") throw new Refused("Photos only.", 415);
      const photo = await read(request, LONGEST_PHOTO);
      if (photo[0] !== 0xff || photo[1] !== 0xd8) throw new Refused("That isn't a photo.", 415);
      studio.show(room, seat, { photo: Buffer.from(photo).toString("base64") });
      return json(response, 200, {});
    }
    if (!type.startsWith("application/json")) throw new Refused("Send JSON.", 415);
    const body = parse(await read(request, 30_000));
    if (what === "open") {
      agreed(body);
      const about = { name: words(body.name, 20, "What’s your name?"), idea: words(body.idea, 300, "Say what the show is about."), game: String(body.game), rounds: Number(body.rounds), colour: String(body.colour) };
      allowShow(seat, visitor(request));
      const room = studio.open(seat, about);
      return json(response, 200, { code: room.code });
    }
    if (what === "forget") { store.forgetSeat(seat); return json(response, 200, {}); }
    const room = studio.get(code);
    if (what === "join") { agreed(body); studio.join(code, seat, words(body.name, 20, "What’s your name?")); return json(response, 200, { code }); }
    const move = Object.hasOwn(moves, what) ? moves[what] : undefined;
    if (!move) throw new Refused("No such thing.", 404);
    move(room, seat, body, visitor(request));
    json(response, 200, {});
  }

  async function hear(request: IncomingMessage, response: ServerResponse, room: Room, seat: string, type: string) {
    if (!SOUND.test(type)) throw new Refused("Sound only.", 415);
    studio.placeOf(room, seat);
    const step = room.steps[room.at];
    if ((step?.kind !== "badly" && step?.kind !== "sell") || room.heard !== null) throw new Refused("Nobody’s listening for that right now.");
    const recording = await read(request, LONGEST_SOUND);
    let heard = "";
    if (store.use("voice", LIMITS.voice)) try { heard = (await voice.listen(recording, type)).slice(0, 800); } catch (error) { warn("Listening failed", error); }
    // By now the show may have gone on to the next step.
    if (room.steps[room.at] === step) studio.hear(room, seat, heard);
    json(response, 200, {});
  }

  /** An open line to one player. While it's open the Sprite stays awake. */
  function watch(room: Room, seat: string, response: ServerResponse) {
    studio.placeOf(room, seat);
    response.writeHead(200, { ...HEADERS, "content-type": "text/event-stream", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" });
    const lines = live.get(room.code) ?? new Map<string, ServerResponse>();
    lines.get(seat)?.end();
    live.set(room.code, lines.set(seat, response));
    const beat = setInterval(() => response.write(": still here\n\n"), HEARTBEAT);
    response.on("close", () => {
      clearInterval(beat);
      if (lines.get(seat) !== response) return;
      lines.delete(seat);
      if (lines.size === 0) live.delete(room.code);
      tell(room);
    });
    studio.back(room);
    tell(room);
    for (const [other, line] of lines) if (other !== seat) send(line, "signal", { hello: true });
  }

  function sound(room: Room, hash: string, response: ServerResponse) {
    const audio = store.line(room.code, hash)?.audio;
    if (!audio) throw new Refused("That was never said.", 404);
    response.writeHead(200, { ...HEADERS, "content-type": "audio/mpeg", "content-length": audio.byteLength, "cache-control": "private, max-age=86400" }).end(audio);
  }

  return createServer((request, response) => {
    answer(request, response).catch((error: unknown) => {
      if (!(error instanceof Refused)) warn("Unexpected", error);
      if (response.headersSent) return response.destroy();
      const { status, message } = error instanceof Refused ? error : { status: 500, message: "Something broke. Please try again." };
      json(response, status, { error: message });
    });
  });
}

const warn = (what: string, error: unknown) => console.warn(`${what}: ${error instanceof Error ? error.message : "unknown"}`);
const json = (response: ServerResponse, status: number, body: unknown) => { response.writeHead(status, { ...HEADERS, "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); };

function words(value: unknown, most: number, otherwise: string) {
  const clean = typeof value === "string" ? value.trim() : "";
  if (!clean) throw new Refused(otherwise, 400);
  if (clean.length > most) throw new Refused(`That’s too long. Keep it under ${most + 1} letters.`, 400);
  return clean;
}
function parse(bytes: Uint8Array): Record<string, unknown> {
  try { const body: unknown = JSON.parse(new TextDecoder().decode(bytes)); if (body && typeof body === "object") return body as Record<string, unknown>; } catch { /* answered below */ }
  throw new Refused("That isn't JSON.", 400);
}
async function read(request: IncomingMessage, most: number) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request as AsyncIterable<Buffer>) {
    size += part.length;
    if (size > most) throw new Refused("That's too big.", 413);
    parts.push(part);
  }
  return new Uint8Array(Buffer.concat(parts));
}

/** No accounts: a random name in a cookie that page code can't read. */
function contestant(request: IncomingMessage, response: ServerResponse) {
  const known = /(?:^|;\s*)seat=([\w-]{32})(?:;|$)/.exec(request.headers.cookie ?? "")?.[1];
  const id = known ?? randomBytes(24).toString("base64url");
  if (!known) response.setHeader("set-cookie", `seat=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${request.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`);
  return id;
}
/** Only a fingerprint of the address, and only for counting. It can be faked, so the daily AI limit is the real stop. */
const visitor = (request: IncomingMessage) => createHash("sha256").update(String(request.headers["fly-client-ip"] ?? request.headers["x-forwarded-for"] ?? request.socket.remoteAddress)).digest("hex").slice(0, 16);

async function page(path: string, method: string, response: ServerResponse) {
  if (method !== "GET" && method !== "HEAD") throw new Refused("Not that way.", 405);
  let wanted = "";
  try { wanted = normalize(decodeURIComponent(path === "/" ? "/index.html" : path)); } catch { throw new Refused("No such page.", 404); }
  const file = join(PUBLIC, wanted);
  if (!file.startsWith(PUBLIC) || !TYPES[extname(file)]) throw new Refused("No such page.", 404);
  const bytes = await readFile(file).catch(() => { throw new Refused("No such page.", 404); });
  response.writeHead(200, { ...HEADERS, "content-type": TYPES[extname(file)], "content-length": bytes.length, "cache-control": extname(file) === ".woff2" ? "public, max-age=31536000" : "no-cache" }).end(method === "HEAD" ? undefined : bytes);
}
