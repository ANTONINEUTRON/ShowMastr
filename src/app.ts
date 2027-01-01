import { createHash, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { listen, ready, speak } from "./connectors.ts";
import { Host } from "./host.ts";
import { close, forget, isOver, judge, play, playing, pointsOf, Refused, skip, startShow, type Contestant } from "./show.ts";
import type { Store } from "./store.ts";

const PUBLIC = join(fileURLToPath(new URL(".", import.meta.url)), "../public");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".txt": "text/plain; charset=utf-8" };
const HEADERS = {
  "content-security-policy": "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "permissions-policy": "camera=(), geolocation=(), microphone=(self)",
};
/** How much one day of a public page may cost. */
export const LIMITS = { shows: 8, showsAnAddress: 40, rulings: 60, listens: 20, ai: Number(process.env.AI_A_DAY ?? 2000), voice: Number(process.env.VOICE_A_DAY ?? 3000) };
const LONGEST_LIST = 1500;
const LONGEST_PROOF = 400;
const LONGEST_SOUND = 2_000_000;
const SOUND = /^audio\/(webm|mp4|ogg|mpeg|wav)\b/;

export interface Voice { speak: typeof speak; listen: typeof listen }

export function makeApp(store: Store, host = new Host(), voice: Voice = { speak, listen }, understudy = new Host(() => Promise.reject(new Error("today's AI limit is reached")))) {
  // One thing at a time for each contestant, so a double tap can't play a round twice.
  const busy = new Set<string>();
  const hostNow = () => (store.use("ai", LIMITS.ai) ? host : understudy);

  const view = (id: string, who: Contestant) => {
    const say = (words: string | null) => (words ? { words, sound: store.addLine(id, words) } : null);
    return {
      show: who.show && {
        ...who.show, opening: say(who.show.opening), finale: say(who.show.finale), points: pointsOf(who.show), over: isOver(who.show),
        rounds: who.show.rounds.map((round) => ({ ...round, intro: say(round.intro), late: say(round.late), verdict: say(round.verdict) })),
      },
      dodged: who.dodged, wardrobe: who.wardrobe, coldOpen: say(who.coldOpen), now: Date.now(),
    };
  };

  const actions: Record<string, (id: string, body: Record<string, unknown>, from: string) => Promise<Contestant>> = {
    async start(id, body, from) {
      const list = words(body.list, LONGEST_LIST, "Tell Chip at least one thing you have to do.");
      const day = typeof body.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : new Date().toISOString().slice(0, 10);
      if (!store.use(`shows:${id}`, LIMITS.shows) || !store.use(`shows:${from}`, LIMITS.showsAnAddress)) throw new Refused("Chip has done all his shows for today. His voice needs a rest. Come back tomorrow.", 429);
      const { opening, rounds } = await hostNow().writeShow(list, store.get(id).dodged);
      return startShow(store.get(id), day, opening, rounds);
    },
    play: async (id, body) => play(store.get(id), key(body), Date.now()),
    async done(id, body) {
      const round = playing(store.get(id), key(body));
      const proof = words(body.proof, LONGEST_PROOF, "Tell Chip what you did. A few words will do.");
      if (!store.use(`rulings:${id}`, LIMITS.rulings)) throw new Refused("That's enough rulings for one day.", 429);
      return finish(judge(store.get(id), round.id, await hostNow().judge(round, proof)));
    },
    skip: async (id, body) => finish(skip(store.get(id), key(body))),
    forget: async (id, body) => forget(store.get(id), words(body.task, 200, "Which one?")),
  };
  const finish = async (who: Contestant) => (who.show && isOver(who.show) && !who.show.finale ? close(who, await hostNow().finale(who.show)) : who);

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const { pathname } = new URL(request.url ?? "/", "http://here");
    const method = request.method ?? "GET";
    if (pathname === "/api/health") return json(response, 200, { ok: true, connectors: await ready() });
    if (!pathname.startsWith("/api/")) return page(pathname, method, response);

    const id = contestant(request, response);
    const [, , what = "", rest = ""] = pathname.split("/");
    if (method === "GET" && what === "show") return json(response, 200, view(id, store.get(id)));
    if (method === "GET" && what === "say") return say(id, rest, response);
    if (method !== "POST") throw new Refused("Not that way.", 405);
    // Another site can't make somebody's browser play for them.
    if (request.headers["sec-fetch-site"] && request.headers["sec-fetch-site"] !== "same-origin") throw new Refused("Not from there.", 403);

    if (what === "listen") {
      const type = request.headers["content-type"] ?? "";
      if (!SOUND.test(type)) throw new Refused("Chip can't listen to that.", 415);
      const sound = await read(request, LONGEST_SOUND);
      if (!store.use(`listens:${id}`, LIMITS.listens) || !store.use("voice", LIMITS.voice)) throw new Refused("Chip's ears are tired. Please type it.", 429);
      try { return json(response, 200, { heard: (await voice.listen(sound, type)).slice(0, LONGEST_LIST) }); } catch (error) { warn("Listening failed", error); throw new Refused("Chip couldn't hear that. Please type it.", 503); }
    }
    if (!(request.headers["content-type"] ?? "").startsWith("application/json")) throw new Refused("Send JSON.", 415);
    const body = parse(await read(request, 10_000));
    if (what === "leave") { store.remove(id); return json(response, 200, view(id, store.get(id))); }
    const action = Object.hasOwn(actions, what) ? actions[what] : undefined;
    if (!action) throw new Refused("No such thing.", 404);
    if (busy.has(id)) throw new Refused("One thing at a time, superstar.");
    busy.add(id);
    try {
      const who = await action(id, body, visitor(request));
      store.put(id, who);
      json(response, 200, view(id, who));
    } finally { busy.delete(id); }
  }

  async function say(id: string, hash: string, response: ServerResponse) {
    const line = store.line(id, hash);
    if (!line) throw new Refused("Chip never said that.", 404);
    let audio = line.audio;
    if (!audio) {
      if (!store.use("voice", LIMITS.voice)) throw new Refused("Chip has lost his voice.", 503);
      try { audio = await voice.speak(line.words); } catch (error) { warn("Speaking failed", error); throw new Refused("Chip has lost his voice.", 503); }
      store.keepAudio(hash, audio);
    }
    response.writeHead(200, { ...HEADERS, "content-type": "audio/mpeg", "content-length": audio.byteLength, "cache-control": "private, max-age=86400" }).end(audio);
  }

  return createServer((request, response) => {
    answer(request, response).catch((error: unknown) => {
      if (!(error instanceof Refused)) warn("Unexpected", error);
      if (response.headersSent) return response.destroy();
      const { status, message } = error instanceof Refused ? error : { status: 500, message: "The set fell down. Please try again." };
      json(response, status, { error: message });
    });
  });
}

const warn = (what: string, error: unknown) => console.warn(`${what}: ${error instanceof Error ? error.message : "unknown"}`);
const json = (response: ServerResponse, status: number, body: unknown) => { response.writeHead(status, { ...HEADERS, "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); };
const key = (body: Record<string, unknown>) => String(body.round ?? "");

function words(value: unknown, most: number, otherwise: string) {
  const clean = typeof value === "string" ? value.trim() : "";
  if (!clean) throw new Refused(otherwise, 400);
  if (clean.length > most) throw new Refused(`That's too long for television. Keep it under ${most} letters.`, 400);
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
